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
import SpeakButton from '../components/cards/SpeakButton.vue'
import SessionSummary from '../components/SessionSummary.vue'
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
}

const router = useRouter()
const phase = ref<'loading' | 'error' | 'cards' | 'summary'>('loading')
const loadError = ref('')
const queue = ref<SessionCard[]>([])
const index = ref(0)
const feedback = ref<Feedback | null>(null)
const summary = ref<SummaryResponse | null>(null)
/** Set when the server said the answer is another word: the card is re-mounted unlocked. */
const anotherWord = ref(false)
const attempt = ref(0)
const wordsError = computed(() => wordsState.status === 'error' && !date)
let date = ''
let pendingInput: AnswerInput | null = null
let alive = true
const ids = new Map<string, string>()

/** Back on a session pinned to a date more than a day ago: the server would reject its answers. */
function onVisibility() {
  if (document.visibilityState !== 'visible' || !date) return
  if (localDate() > addDays(date, 1)) void router.push('/')
}

onMounted(() => document.addEventListener('visibilitychange', onVisibility))
onUnmounted(() => {
  alive = false
  document.removeEventListener('visibilitychange', onVisibility)
})

function lookup(card: SessionCard): { word: Word; meaning: Meaning } | null {
  const word = wordsState.words.find((w) => w.id === card.wordId)
  const meaning = word?.meanings.find((m) => m.id === card.meaningId)
  return word && meaning ? { word, meaning } : null
}

const card = computed(() => (phase.value === 'cards' ? queue.value[index.value] ?? null : null))
const current = computed(() => (card.value ? lookup(card.value) : null))
const note = computed(() => (card.value && current.value ? meaningNote(current.value.word, card.value.meaningId) : null))

const feedbackText = computed(() => {
  const f = feedback.value
  const c = current.value
  if (!f || !c) return ''
  if (f.result === 'correct') return f.usedHint ? '✅ Correct (hint used — not counted)' : '✅ Correct'
  if (f.result === 'almost') return `Almost — it's spelled "${f.localAlmost ?? c.word.text}"`
  return `The answer is "${c.word.text}"`
})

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

async function advance() {
  feedback.value = null
  pendingInput = null
  anotherWord.value = false
  attempt.value = 0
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
    feedback.value = { result: local, usedHint: payload.usedHint, localAlmost, status: 'acked', error: '' }
    return
  }
  anotherWord.value = false
  feedback.value = { result: local, usedHint: payload.usedHint, localAlmost, status: 'pending', error: '' }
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
  try {
    const resp = await postAnswer(input)
    if (!alive || card.value !== c) return
    upsertMeaning(resp.meaning)
    if (resp.result === 'wrong') queue.value = requeueWrong(queue.value, c)
    f.result = resp.result
    f.status = 'acked'
  } catch (e) {
    if (!alive || card.value !== c) return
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

function retryWords() {
  loadWords().catch(() => {})
}

function retry() {
  const c = card.value
  if (c) void send(c)
}

watch(
  () => wordsState.status,
  (s) => {
    if (s === 'ready' && phase.value === 'loading' && !date) void load()
  },
  { immediate: true },
)
</script>

<template>
  <main class="session">
    <template v-if="wordsError">
      <p role="alert" class="error">Couldn't load your words.</p>
      <button type="button" @click="retryWords">Retry</button>
    </template>
    <p v-else-if="phase === 'loading'" class="muted">Loading…</p>
    <template v-else-if="phase === 'error'">
      <p role="alert" class="error">{{ loadError }}</p>
      <button type="button" @click="date ? settle() : load()">Retry</button>
    </template>
    <template v-else-if="phase === 'cards' && card && current">
      <p class="progress">card {{ index + 1 }} of {{ queue.length }}<span v-if="card.practice"> · practice</span></p>
      <FlashCard
        v-if="card.step === 'flashcard'"
        :key="attempt ? `${card.key}:${attempt}` : card.key"
        :meaning="current.meaning"
        :word="current.word"
        :words="wordsState.words"
        @done="advance"
      />
      <ChooseCard
        v-else-if="card.step === 'choose'"
        :key="attempt ? `${card.key}:${attempt}` : card.key"
        :meaning="current.meaning"
        :word="current.word"
        :words="wordsState.words"
        @answer="onAnswer"
      />
      <WriteCard
        v-else
        :key="attempt ? `${card.key}:${attempt}` : card.key"
        :meaning="current.meaning"
        :word="current.word"
        :words="wordsState.words"
        @answer="onAnswer"
      />
      <p v-if="anotherWord" role="status" class="another">That's another word from your list. Which one is it?</p>
      <div v-if="feedback" class="feedback">
        <p data-testid="feedback" :class="['result', feedback.result]">{{ feedbackText }}</p>
        <p class="word"><strong>{{ current.word.text }}</strong> <SpeakButton :text="current.word.text" /></p>
        <p v-if="note" class="note">{{ note }}</p>
        <template v-if="feedback.status === 'error'">
          <p role="alert" class="error">{{ feedback.error }}</p>
          <button type="button" @click="retry">Retry</button>
        </template>
        <template v-if="feedback.status === 'stale'">
          <p role="alert" class="error">This session is out of date.</p>
          <button type="button" class="primary" @click="router.push('/')">Back to Today</button>
        </template>
        <button v-else type="button" class="primary" :disabled="feedback.status !== 'acked'" @click="advance">Next</button>
      </div>
    </template>
    <SessionSummary v-else-if="phase === 'summary' && summary" :summary="summary" @done="router.push('/')" />
  </main>
</template>

<style scoped>
.session { max-width: 640px; margin: 0 auto; padding: 16px; box-sizing: border-box; }
.progress { color: #666; margin: 0 0 0.75rem; }
.feedback { margin-top: 1rem; }
.result { font-size: 1.125rem; font-weight: 600; }
.result.correct { color: #1e7b34; }
.result.almost { color: #9a6700; }
.result.wrong { color: #b00020; }
.note { color: #666; }
.muted { color: #666; }
.error { color: #b00020; }
.primary { width: 100%; min-height: 44px; margin-top: 0.5rem; }
</style>
