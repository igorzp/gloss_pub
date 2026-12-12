<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, localDate } from '../api'
import { getSummary, getToday, postAnswer, startToday } from '../sessionApi'
import { buildQueue, meaningNote, requeueWrong } from '../session/queue'
import type { SessionCard } from '../session/queue'
import { loadWords, upsertMeaning, wordsState } from '../store/words'
import FlashCard from '../components/cards/FlashCard.vue'
import ChooseCard from '../components/cards/ChooseCard.vue'
import WriteCard from '../components/cards/WriteCard.vue'
import CardFeedback from '../components/cards/CardFeedback.vue'
import SessionSummary from '../components/SessionSummary.vue'
import StudyHeader from '../components/StudyHeader.vue'
import FlipCard from '../components/ui/FlipCard.vue'
import BusyButton from '../components/ui/BusyButton.vue'
import Skeleton from '../components/ui/Skeleton.vue'
import { useStudying } from '../chrome'
import { progressLine } from '../progressLine'
import type { AnswerInput, SummaryResponse } from '../../shared/api'
import { addDays } from '../../shared/rules/dates'
import type { CheckResult } from '../../shared/rules/check'
import type { AnswerResult, Meaning, Word } from '../../shared/types'

type ChoosePayload = { mode: 'choose'; chosenWordId: number; usedHint: boolean; local: AnswerResult }
type WritePayload = { mode: 'write'; rawAnswer: string; usedHint: boolean; local: CheckResult }

interface Feedback {
  result: AnswerResult
  usedHint: boolean
  /** The accepted form the local check found the answer one edit away from, if it said almost. */
  localAlmost: string | null
  status: 'pending' | 'acked' | 'error' | 'stale'
  error: string
  /** The saved-progress note from `progressLine`, set once the save is acked. */
  progress: string | null
  /** The save has been pending for over a second: show that it is still saving. */
  slow: boolean
}

const SLOW_SAVE_MS = 1000
const STEP_LABELS = { flashcard: 'Flashcard', choose: 'Choose', write: 'Write' } as const

const router = useRouter()
const phase = ref<'loading' | 'error' | 'cards' | 'summary'>('loading')
const loadError = ref('')
const queue = ref<SessionCard[]>([])
const index = ref(0)
const feedback = ref<Feedback | null>(null)
const summary = ref<SummaryResponse | null>(null)
/** Set when the server said the answer is another word: the card is re-mounted unlocked. */
const anotherWord = ref(false)
/** The flashcard's word is shown: the bottom bar offers Knew it / Didn't. */
const flashShown = ref(false)
const attempt = ref(0)
const wordsError = computed(() => wordsState.status === 'error' && !date)
/** A Retry's request is running: its button shows "Retrying…" and ignores taps. */
const retrying = ref(false)
let date = ''
let pendingInput: AnswerInput | null = null
let alive = true
let slowTimer: ReturnType<typeof setTimeout> | undefined
const ids = new Map<string, string>()

useStudying(() => phase.value === 'cards')

function clearSlowTimer() {
  clearTimeout(slowTimer)
  slowTimer = undefined
}

/** Back on a session pinned to a date more than a day ago: the server would reject its answers. */
function onVisibility() {
  if (document.visibilityState !== 'visible' || !date) return
  if (localDate() > addDays(date, 1)) void router.push('/')
}

onMounted(() => document.addEventListener('visibilitychange', onVisibility))
onUnmounted(() => {
  alive = false
  clearSlowTimer()
  document.removeEventListener('visibilitychange', onVisibility)
})

function lookup(card: SessionCard): { word: Word; meaning: Meaning } | null {
  const word = wordsState.words.find((w) => w.id === card.wordId)
  const meaning = word?.meanings.find((m) => m.id === card.meaningId)
  return word && meaning ? { word, meaning } : null
}

const card = computed(() => (phase.value === 'cards' ? queue.value[index.value] ?? null : null))
const current = computed(() => (card.value ? lookup(card.value) : null))
const modeLabel = computed(() =>
  card.value ? STEP_LABELS[card.value.step] + (card.value.practice ? ' · practice' : '') : '',
)
const note = computed(() => (card.value && current.value ? meaningNote(current.value.word, card.value.meaningId) : null))

function messageFor(e: unknown): string {
  if (e instanceof ApiError && e.kind === 'network') return 'Network error — check your connection'
  if (e instanceof ApiError && e.kind === 'unauthorized') return 'Not authorized'
  return 'Something went wrong'
}

async function load() {
  phase.value = 'loading'
  try {
    let t = await getToday()
    if (!alive) return
    if (t.items === null) t = await startToday()
    if (!alive) return
    const items = t.items ?? []
    const known = new Set(wordsState.words.flatMap((w) => w.meanings.map((m) => m.id)))
    if (items.some((i) => !i.answered && !known.has(i.meaningId))) {
      // A meaning added on another device: refresh the words; items still missing after that are skipped.
      await loadWords()
      if (!alive) return
    }
    date = t.date
    queue.value = buildQueue(items, wordsState.words)
    index.value = 0
    phase.value = 'cards'
    await settle()
  } catch (e) {
    if (!alive) return
    loadError.value = messageFor(e)
    phase.value = 'error'
  }
}

/** Skip cards whose word or meaning is gone; finish when the queue is exhausted. */
async function settle() {
  while (index.value < queue.value.length && !lookup(queue.value[index.value])) index.value++
  if (index.value < queue.value.length) return
  phase.value = 'loading'
  try {
    const s = await getSummary(date)
    if (!alive) return
    summary.value = s
    phase.value = 'summary'
  } catch (e) {
    if (!alive) return
    loadError.value = messageFor(e)
    phase.value = 'error'
  }
}

function resetCard() {
  clearSlowTimer()
  feedback.value = null
  pendingInput = null
  anotherWord.value = false
  flashShown.value = false
  attempt.value = 0
}

async function advance() {
  resetCard()
  index.value++
  await settle()
}

function idFor(key: string): string {
  let id = ids.get(key)
  if (!id) {
    id = crypto.randomUUID()
    ids.set(key, id)
  }
  return id
}

function onAnswer(payload: ChoosePayload | WritePayload) {
  const c = card.value
  if (!c || feedback.value) return
  const local: AnswerResult = payload.mode === 'choose' ? payload.local : (payload.local.kind as AnswerResult)
  const localAlmost = payload.mode === 'write' && payload.local.kind === 'almost' ? payload.local.expected : null
  if (!c.graded) {
    feedback.value = { result: local, usedHint: payload.usedHint, localAlmost, status: 'acked', error: '', progress: null, slow: false }
    return
  }
  anotherWord.value = false
  feedback.value = { result: local, usedHint: payload.usedHint, localAlmost, status: 'pending', error: '', progress: null, slow: false }
  const { local: _local, ...rest } = payload
  pendingInput = { id: idFor(c.key), date, meaningId: c.meaningId, ...rest }
  void send(c)
}

async function send(c: SessionCard) {
  const input = pendingInput
  const f = feedback.value
  if (!input || !f) return
  f.status = 'pending'
  f.error = ''
  f.slow = false
  clearSlowTimer()
  slowTimer = setTimeout(() => {
    if (f.status === 'pending') f.slow = true
  }, SLOW_SAVE_MS)
  try {
    const resp = await postAnswer(input)
    if (!alive || card.value !== c) return
    clearSlowTimer()
    f.slow = false
    upsertMeaning(resp.meaning)
    if (resp.result === 'wrong') queue.value = requeueWrong(queue.value, c)
    f.result = resp.result
    f.progress = progressLine(resp)
    f.status = 'acked'
  } catch (e) {
    if (!alive || card.value !== c) return
    clearSlowTimer()
    f.slow = false
    const code = e instanceof ApiError ? (e.body as { error?: string } | undefined)?.error : undefined
    if (e instanceof ApiError && e.kind === 'http') {
      // already_answered: done; not_found / not_in_plan: our copy is stale, skip.
      if (e.status === 404 || (e.status === 409 && (code === 'already_answered' || code === 'not_in_plan'))) {
        return advance()
      }
      if (e.status === 409 && code === 'another_word') {
        // Nothing was stored, so the same id is reused when the user answers again.
        feedback.value = null
        pendingInput = null
        anotherWord.value = true
        attempt.value++
        loadWords().catch(() => {})
        return
      }
      if (e.status === 400) {
        f.status = 'stale'
        return
      }
    }
    f.status = 'error'
    f.error = e instanceof ApiError && e.kind === 'network' ? "Couldn't save — check your connection" : "Couldn't save"
  }
}

/** Runs a Retry's request once at a time, keeping its button busy until it settles. */
async function runRetry(request: () => Promise<unknown>) {
  if (retrying.value) return
  retrying.value = true
  try {
    await request()
  } catch {
    // The request's own state (wordsState, phase, feedback) reports the failure.
  } finally {
    retrying.value = false
  }
}

function retryWords() {
  void runRetry(loadWords)
}

function retryLoad() {
  void runRetry(() => (date ? settle() : load()))
}

function retry() {
  const c = card.value
  if (c) void runRetry(() => send(c))
}

// A background refresh removed the word or meaning being shown: skip on.
watch(
  () => phase.value === 'cards' && !!card.value && !current.value,
  (vanished) => {
    if (!vanished) return
    resetCard()
    void settle()
  },
)

watch(
  () => wordsState.status,
  (s) => {
    if (s === 'ready' && phase.value === 'loading' && !date) void load()
  },
  { immediate: true },
)
</script>

<template>
  <main class="page">
    <template v-if="wordsError">
      <p role="alert" class="error">Couldn't load your words.</p>
      <BusyButton :busy="retrying" busy-label="Retrying…" @click="retryWords">Retry</BusyButton>
    </template>
    <Skeleton v-else-if="phase === 'loading'" />
    <template v-else-if="phase === 'error'">
      <p role="alert" class="error">{{ loadError }}</p>
      <BusyButton :busy="retrying" busy-label="Retrying…" @click="retryLoad">Retry</BusyButton>
    </template>
    <div v-else-if="phase === 'cards' && card && current" class="study">
      <StudyHeader class="header" :index="index" :total="queue.length" :label="modeLabel" @close="router.push('/')" />
      <FlipCard class="session-card" :flipped="!!feedback">
        <template #front>
          <FlashCard
            v-if="card.step === 'flashcard'"
            :key="attempt ? `${card.key}:${attempt}` : card.key"
            :meaning="current.meaning"
            :word="current.word"
            :words="wordsState.words"
            @shown="flashShown = true"
          />
          <ChooseCard
            v-else-if="card.step === 'choose'"
            :key="attempt ? `${card.key}:${attempt}` : card.key"
            :meaning="current.meaning"
            :word="current.word"
            :words="wordsState.words"
            :vary-prompt="wordsState.settings?.varyPrompt ?? false"
            @answer="onAnswer"
          />
          <WriteCard
            v-else
            :key="attempt ? `${card.key}:${attempt}` : card.key"
            :meaning="current.meaning"
            :word="current.word"
            :words="wordsState.words"
            :vary-prompt="wordsState.settings?.varyPrompt ?? false"
            @answer="onAnswer"
          />
        </template>
        <template #back>
          <CardFeedback
            v-if="feedback"
            :result="feedback.result"
            :used-hint="feedback.usedHint"
            :almost-form="feedback.localAlmost"
            :word="current.word"
            :note="note"
            :progress="feedback.progress"
          />
        </template>
      </FlipCard>
      <p v-if="anotherWord" role="status" class="another">That's another word from your list. Which one is it?</p>
      <!-- Outside the flipping card: a transformed ancestor would stop this bar pinning to the screen. -->
      <div v-if="feedback || flashShown" class="card-actions">
        <p v-if="flashShown" class="nudge muted">Did you recall it before looking?</p>
        <div v-if="flashShown" class="pair">
          <button type="button" class="btn-primary" @click="advance">Knew it</button>
          <button type="button" class="btn-ghost" @click="advance">Didn't</button>
        </div>
        <template v-else-if="feedback">
          <template v-if="feedback.status === 'error'">
            <p role="alert" class="error">{{ feedback.error }}</p>
            <BusyButton :busy="retrying" busy-label="Retrying…" @click="retry">Retry</BusyButton>
          </template>
          <template v-else-if="feedback.status === 'stale'">
            <p role="alert" class="error">This session is out of date.</p>
            <button type="button" class="btn-primary" @click="router.push('/')">Back to Today</button>
          </template>
          <template v-else>
            <p v-if="feedback.status === 'pending' && feedback.slow" role="status" class="saving muted">Saving your answer…</p>
            <BusyButton
              class="btn-primary"
              :busy="feedback.status === 'pending' && feedback.slow"
              busy-label="Saving…"
              :disabled="feedback.status !== 'acked'"
              @click="advance"
            >Next</BusyButton>
          </template>
        </template>
      </div>
    </div>
    <SessionSummary v-else-if="phase === 'summary' && summary" :summary="summary" @done="router.push('/')" />
  </main>
</template>

<style scoped>
.nudge { margin: 0; text-align: center; font-size: 14px; }
.header { margin: -8px -16px 16px; }
.saving { margin: 0; text-align: center; font-size: 14px; }
.card-actions .error { margin: 0; }
.another { margin: 12px 0 0; color: var(--ink-soft); }
</style>
