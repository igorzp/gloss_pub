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
import type { CheckResult } from '../../shared/rules/check'
import type { AnswerResult, Meaning, Word } from '../../shared/types'

const props = defineProps<{ rng?: () => number }>()
const rng = () => (props.rng ?? Math.random)()

type ChoosePayload = { mode: 'choose'; usedHint: boolean; local: AnswerResult }
type WritePayload = { mode: 'write'; usedHint: boolean; local: CheckResult }

const scopes: Array<{ value: PracticeScope; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'learning', label: 'Learning' },
  { value: 'review', label: 'Review' },
  { value: 'known', label: 'Known' },
  { value: 'most-missed', label: 'Most missed' },
  { value: 'recent', label: 'Recently added' },
]
const modes: Array<{ value: PracticeMode; label: string }> = [
  { value: 'flashcard', label: 'Flashcards' },
  { value: 'choose', label: 'Choose' },
  { value: 'write', label: 'Write' },
]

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
const tally = reactive({ correct: 0, wrong: 0, almost: 0 })
let requeued = new Set<number>()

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

const empty = computed(
  () => wordsState.status === 'ready' && practiceMeanings(wordsState.words, scope.value).length === 0,
)

function retryWords() {
  loadWords().catch(() => {})
}

function start() {
  if (wordsState.status !== 'ready') return
  const q = buildPracticeQueue(wordsState.words, scope.value, mode.value, rng)
  if (q.length === 0) return
  queue.value = q
  index.value = 0
  feedback.value = null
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
    settle()
  },
)
</script>

<template>
  <main class="practice">
    <template v-if="phase === 'setup'">
      <h1>Practice</h1>
      <div class="segmented" role="group" aria-label="Scope">
        <button
          v-for="s in scopes"
          :key="s.value"
          type="button"
          :aria-pressed="scope === s.value"
          @click="scope = s.value"
        >{{ s.label }}</button>
      </div>
      <div class="segmented" role="group" aria-label="Mode">
        <button
          v-for="m in modes"
          :key="m.value"
          type="button"
          :aria-pressed="mode === m.value"
          @click="mode = m.value"
        >{{ m.label }}</button>
      </div>
      <p v-if="wordsState.status === 'idle' || wordsState.status === 'loading'" class="muted">Loading…</p>
      <template v-else-if="wordsState.status === 'error'">
        <p role="alert" class="error">Couldn't load your words.</p>
        <button type="button" @click="retryWords">Retry</button>
      </template>
      <template v-else>
        <p v-if="empty" role="status" class="muted">Nothing to practise in this scope yet.</p>
        <button v-if="!empty" type="button" class="primary" @click="start">Start practice</button>
      </template>
    </template>
    <template v-else-if="phase === 'cards' && card && current">
      <p class="progress">card {{ index + 1 }} of {{ queue.length }} · practice</p>
      <FlashCard
        v-if="card.step === 'flashcard'"
        :key="card.key"
        :meaning="current.meaning"
        :word="current.word"
        :words="wordsState.words"
        @done="onFlashcard"
      />
      <ChooseCard
        v-else-if="card.step === 'choose'"
        :key="card.key"
        :meaning="current.meaning"
        :word="current.word"
        :words="wordsState.words"
        :rng="rng"
        @answer="onAnswer"
      />
      <WriteCard
        v-else
        :key="card.key"
        :meaning="current.meaning"
        :word="current.word"
        :words="wordsState.words"
        @answer="onAnswer"
      />
      <CardFeedback
        v-if="feedback"
        :result="feedback.result"
        :used-hint="feedback.usedHint"
        :almost-form="feedback.almostForm"
        :word="current.word"
        :note="note"
        :show-hint-note="false"
      >
        <button type="button" class="primary" @click="advance">Next</button>
      </CardFeedback>
    </template>
    <template v-else-if="phase === 'end'">
      <h1>Practice done</h1>
      <p class="tally">{{ tallyText }}</p>
      <button type="button" class="primary" @click="again">Practice again</button>
      <button type="button" class="primary" @click="router.push('/')">Done</button>
    </template>
  </main>
</template>

<style scoped>
.practice { max-width: 640px; margin: 0 auto; padding: 16px; box-sizing: border-box; }
.segmented { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }
.segmented button { flex: 1 1 auto; min-height: 44px; }
.segmented button[aria-pressed='true'] { background: #1a1a1a; color: #fff; }
.progress { color: #666; margin: 0 0 0.75rem; }
.muted { color: #666; }
.error { color: #b00020; }
.tally { font-size: 1.125rem; }
.primary { width: 100%; min-height: 44px; margin-top: 0.5rem; }
</style>
