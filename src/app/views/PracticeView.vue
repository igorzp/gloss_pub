<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { buildPracticeQueue, practiceMeanings } from '../practice/queue'
import type { PracticeMode, PracticeScope } from '../practice/queue'
import { meaningNote } from '../session/queue'
import type { SessionCard } from '../session/queue'
import { loadWords, wordsState } from '../store/words'
import FlashCard from '../components/cards/FlashCard.vue'
import ChooseCard from '../components/cards/ChooseCard.vue'
import WriteCard from '../components/cards/WriteCard.vue'
import CardFeedback from '../components/cards/CardFeedback.vue'
import StudyHeader from '../components/StudyHeader.vue'
import FlipCard from '../components/ui/FlipCard.vue'
import PillGroup from '../components/ui/PillGroup.vue'
import BusyButton from '../components/ui/BusyButton.vue'
import Skeleton from '../components/ui/Skeleton.vue'
import { useStudying } from '../chrome'
import type { CheckResult } from '../../shared/rules/check'
import type { AnswerResult, Meaning, Word } from '../../shared/types'

const props = defineProps<{ rng?: () => number }>()
const rng = () => (props.rng ?? Math.random)()

type ChoosePayload = { mode: 'choose'; usedHint: boolean; local: AnswerResult }
type WritePayload = { mode: 'write'; usedHint: boolean; local: CheckResult }

const scopes: Array<{ value: PracticeScope; label: string; hint: string }> = [
  { value: 'all', label: 'All', hint: 'Every word in your list' },
  { value: 'learning', label: 'Learning', hint: "Words you're still learning in Today" },
  { value: 'review', label: 'Review', hint: 'Learned words coming back at growing gaps' },
  { value: 'known', label: 'Known', hint: 'Words you know well' },
  { value: 'most-missed', label: 'Most missed', hint: 'The words you got wrong most often' },
  { value: 'recent', label: 'Recently added', hint: 'The words you added last' },
]
const modes: Array<{ value: PracticeMode; label: string; hint: string }> = [
  { value: 'flashcard', label: 'Flashcards', hint: 'See the explanation, recall the word' },
  { value: 'choose', label: 'Choose', hint: 'Pick the word from a few options' },
  { value: 'write', label: 'Write', hint: 'Type the word yourself' },
]

const STEP_LABELS = { flashcard: 'Flashcard', choose: 'Choose', write: 'Write' } as const
const STORAGE_KEY = 'gloss:practice'

function readChoice(): { scope: PracticeScope; mode: PracticeMode } {
  const fallback = { scope: 'all' as PracticeScope, mode: 'flashcard' as PracticeMode }
  try {
    if (typeof window === 'undefined') return fallback
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const v = JSON.parse(raw) as { scope?: unknown; mode?: unknown }
    return {
      scope: scopes.find((s) => s.value === v.scope)?.value ?? fallback.scope,
      mode: modes.find((m) => m.value === v.mode)?.value ?? fallback.mode,
    }
  } catch {
    return fallback
  }
}

function saveChoice(choice: { scope: PracticeScope; mode: PracticeMode }) {
  try {
    if (typeof window === 'undefined') return
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(choice))
  } catch {
    // Storage unavailable: the choice just isn't remembered.
  }
}

interface Feedback {
  result: AnswerResult
  usedHint: boolean
  almostForm: string | null
}

const router = useRouter()
const initial = readChoice()
const scope = ref<PracticeScope>(initial.scope)
const mode = ref<PracticeMode>(initial.mode)
const phase = ref<'setup' | 'cards' | 'end'>('setup')
const queue = ref<SessionCard[]>([])
const index = ref(0)
const feedback = ref<Feedback | null>(null)
/** The flashcard's word is shown: the bottom bar offers Knew it / Didn't. */
const flashShown = ref(false)
const tally = reactive({ correct: 0, wrong: 0, almost: 0 })
let requeued = new Set<number>()

useStudying(() => phase.value !== 'setup')

watch([scope, mode], ([s, m]) => {
  saveChoice({ scope: s, mode: m })
})

function lookup(c: SessionCard): { word: Word; meaning: Meaning } | null {
  const word = wordsState.words.find((w) => w.id === c.wordId)
  const meaning = word?.meanings.find((m) => m.id === c.meaningId)
  return word && meaning ? { word, meaning } : null
}

const card = computed(() => (phase.value === 'cards' ? queue.value[index.value] ?? null : null))
const current = computed(() => (card.value ? lookup(card.value) : null))
const note = computed(() => (card.value && current.value ? meaningNote(current.value.word, card.value.meaningId) : null))
const tallyText = computed(
  () =>
    `✅ ${tally.correct} correct · ❌ ${tally.wrong} wrong` + (tally.almost > 0 ? ` · 🟡 ${tally.almost} almost` : ''),
)

const scopeCount = computed(() => practiceMeanings(wordsState.words, scope.value).length)
const empty = computed(() => wordsState.status === 'ready' && scopeCount.value === 0)
const scopeHint = computed(() => {
  const hint = scopes.find((s) => s.value === scope.value)!.hint
  if (wordsState.status !== 'ready') return hint
  return `${hint} · ${empty.value ? 'No words here yet' : `${scopeCount.value} to practise`}`
})
const modeHint = computed(() => modes.find((m) => m.value === mode.value)!.hint)

/** A Retry's request is running: its button shows "Retrying…" and ignores taps. */
const retrying = ref(false)

async function retryWords() {
  if (retrying.value) return
  retrying.value = true
  try {
    await loadWords()
  } catch {
    // wordsState reports the failure.
  } finally {
    retrying.value = false
  }
}

function start() {
  if (wordsState.status !== 'ready') return
  const q = buildPracticeQueue(wordsState.words, scope.value, mode.value, rng)
  if (q.length === 0) return
  queue.value = q
  index.value = 0
  feedback.value = null
  flashShown.value = false
  tally.correct = 0
  tally.wrong = 0
  tally.almost = 0
  requeued = new Set()
  phase.value = 'cards'
  settle()
}

/** Skip cards whose word or meaning is gone; end the round when the queue is exhausted. */
function settle() {
  while (index.value < queue.value.length && !lookup(queue.value[index.value])) index.value++
  if (index.value >= queue.value.length) phase.value = 'end'
}

function advance() {
  feedback.value = null
  flashShown.value = false
  index.value++
  settle()
}

/** Tally a result; a wrong one is asked again once, at the end of the round. */
function record(c: SessionCard, result: AnswerResult) {
  tally[result]++
  if (result !== 'wrong' || requeued.has(c.meaningId)) return
  requeued.add(c.meaningId)
  queue.value = [...queue.value, { ...c, key: c.key + ':again' }]
}

function onFlashcard({ knew }: { knew: boolean }) {
  const c = card.value
  if (!c) return
  record(c, knew ? 'correct' : 'wrong')
  advance()
}

function onAnswer(payload: ChoosePayload | WritePayload) {
  const c = card.value
  if (!c || feedback.value) return
  const result: AnswerResult = payload.mode === 'choose' ? payload.local : (payload.local.kind as AnswerResult)
  const almostForm = payload.mode === 'write' && payload.local.kind === 'almost' ? payload.local.expected : null
  feedback.value = { result, usedHint: payload.usedHint, almostForm }
  record(c, result)
}

function again() {
  phase.value = 'setup'
}

// The word or meaning being shown was removed from the store: skip on.
watch(
  () => phase.value === 'cards' && !!card.value && !current.value,
  (vanished) => {
    if (!vanished) return
    feedback.value = null
    flashShown.value = false
    settle()
  },
)
</script>

<template>
  <main class="page">
    <template v-if="phase === 'setup'">
      <h1 class="screen-title">Practice</h1>
      <section class="setup-group">
        <h2 class="setup-label">Which words</h2>
        <PillGroup v-model="scope" :options="scopes" ariaLabel="Which words" />
        <p class="setup-hint muted" role="status" data-test="scope-hint">{{ scopeHint }}</p>
      </section>
      <section class="setup-group">
        <h2 class="setup-label">How</h2>
        <PillGroup v-model="mode" :options="modes" ariaLabel="How" />
        <p class="setup-hint muted" data-test="mode-hint">{{ modeHint }}</p>
      </section>
      <Skeleton v-if="wordsState.status === 'idle' || wordsState.status === 'loading'" :lines="2" />
      <template v-else-if="wordsState.status === 'error'">
        <p role="alert" class="error">Couldn't load your words.</p>
        <BusyButton :busy="retrying" busy-label="Retrying…" @click="retryWords">Retry</BusyButton>
      </template>
      <template v-else>
        <button v-if="!empty" type="button" class="btn-primary start" @click="start">Start practice</button>
      </template>
    </template>
    <div v-else-if="phase === 'cards' && card && current" class="study">
      <StudyHeader class="header" :index="index" :total="queue.length" :label="STEP_LABELS[card.step]" @close="phase = 'setup'" />
      <FlipCard class="practice-card" :flipped="!!feedback">
        <template #front>
          <FlashCard
            v-if="card.step === 'flashcard'"
            :key="card.key"
            :meaning="current.meaning"
            :word="current.word"
            :words="wordsState.words"
            @shown="flashShown = true"
          />
          <ChooseCard
            v-else-if="card.step === 'choose'"
            :key="card.key"
            :meaning="current.meaning"
            :word="current.word"
            :words="wordsState.words"
            :rng="rng"
            :vary-prompt="wordsState.settings?.varyPrompt ?? false"
            @answer="onAnswer"
          />
          <WriteCard
            v-else
            :key="card.key"
            :meaning="current.meaning"
            :word="current.word"
            :words="wordsState.words"
            :rng="rng"
            :vary-prompt="wordsState.settings?.varyPrompt ?? false"
            @answer="onAnswer"
          />
        </template>
        <template #back>
          <CardFeedback
            v-if="feedback"
            :result="feedback.result"
            :used-hint="feedback.usedHint"
            :almost-form="feedback.almostForm"
            :word="current.word"
            :note="note"
            :show-hint-note="false"
          />
        </template>
      </FlipCard>
      <!-- Outside the flipping card: a transformed ancestor would stop this bar pinning to the screen. -->
      <div v-if="feedback || flashShown" class="card-actions">
        <p v-if="flashShown" class="nudge muted">Did you recall it before looking?</p>
        <div v-if="flashShown" class="pair">
          <button type="button" class="btn-primary" @click="onFlashcard({ knew: true })">Knew it</button>
          <button type="button" class="btn-ghost" @click="onFlashcard({ knew: false })">Didn't</button>
        </div>
        <button v-else type="button" class="btn-primary" @click="advance">Next</button>
      </div>
    </div>
    <template v-else-if="phase === 'end'">
      <h1 class="screen-title">Practice done</h1>
      <div class="card end-card">
        <p class="tally serif">{{ tallyText }}</p>
        <button type="button" class="btn-primary" @click="again">Practice again</button>
        <button type="button" class="btn-ghost" @click="router.push('/')">Done</button>
      </div>
    </template>
  </main>
</template>

<style scoped>
.nudge { margin: 0; text-align: center; font-size: 14px; }
.header { margin: -8px -16px 16px; }
.setup-group { margin-bottom: 24px; }
.setup-label { margin: 0 0 8px; color: var(--muted); font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
.setup-hint { margin: 8px 0 0; font-size: 14px; }
.start { width: 100%; }
.end-card { display: flex; flex-direction: column; gap: 12px; padding: 20px; }
.tally { margin: 0; font-size: 20px; text-align: center; color: var(--ink); }
</style>
