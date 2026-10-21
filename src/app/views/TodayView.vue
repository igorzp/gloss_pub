<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watchEffect } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError } from '../api'
import { getToday, startToday } from '../sessionApi'
import BusyButton from '../components/ui/BusyButton.vue'
import Skeleton from '../components/ui/Skeleton.vue'
import RandomWord from '../components/RandomWord.vue'
import { wordsState } from '../store/words'
import type { TodayResponse } from '../../shared/api'

const props = defineProps<{ rng?: () => number }>()
const rng = () => (props.rng ?? Math.random)()

const router = useRouter()
const today = ref<TodayResponse | null>(null)
const error = ref('')
const starting = ref(false)
/** A Retry's request is running: its button shows "Retrying…" and ignores taps. */
const retrying = ref(false)
const formatDate = () => new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
const dateLabel = ref(formatDate())

const unanswered = computed(() => today.value?.items?.filter((i) => !i.answered) ?? [])
const counts = computed(() => {
  const t = today.value
  if (!t) return null
  if (t.items === null) return t.preview
  const reviews = unanswered.value.filter((i) => i.kind === 'review').length
  return { reviews, learning: unanswered.value.length - reviews }
})
const state = computed<'start' | 'resume' | 'done' | null>(() => {
  const t = today.value
  if (!t) return null
  // Decide from the items first: a completed day can still have a plan to start or resume.
  // With no plan and nothing to preview, an uncompleted day still offers Start: an empty Start records the completion.
  if (t.items === null) return t.preview.reviews + t.preview.learning > 0 || !t.completed ? 'start' : 'done'
  return unanswered.value.length > 0 ? 'resume' : 'done'
})

const remaining = computed(() => (counts.value ? counts.value.reviews + counts.value.learning : 0))
const progress = computed(() => {
  const items = today.value?.items
  // No plan yet, or an empty one: a bar would only read "0 of 0 done".
  if (!items || items.length === 0) return null
  return { done: items.filter((i) => i.answered).length, total: items.length }
})

/** A word already met (not new), picked once per visit; a word deleted meanwhile is re-picked. */
const pickedId = ref<number | null>(null)
const metMeanings = computed(() =>
  wordsState.words.flatMap((w) => w.meanings.filter((m) => m.progress.stage !== 'new').map((m) => ({ word: w, meaning: m }))),
)
const randomWord = computed(() => metMeanings.value.find((p) => p.meaning.id === pickedId.value) ?? null)
watchEffect(() => {
  if (wordsState.status !== 'ready' || randomWord.value) return
  const pool = metMeanings.value
  pickedId.value = pool.length ? pool[Math.floor(rng() * pool.length)].meaning.id : null
})

function messageFor(e: unknown): string {
  if (e instanceof ApiError && e.kind === 'network') return 'Network error — check your connection'
  if (e instanceof ApiError && e.kind === 'unauthorized') return 'Not authorized'
  return 'Something went wrong'
}

let loadSeq = 0
async function load() {
  const seq = ++loadSeq
  try {
    const t = await getToday()
    if (seq !== loadSeq) return
    today.value = t
    dateLabel.value = formatDate()
    error.value = ''
  } catch (e) {
    if (seq !== loadSeq) return
    error.value = messageFor(e)
  }
}

async function retry() {
  if (retrying.value) return
  retrying.value = true
  try {
    await load()
  } finally {
    retrying.value = false
  }
}

async function start() {
  if (starting.value) return
  starting.value = true
  try {
    const t = await startToday()
    loadSeq++
    today.value = t
    error.value = ''
    if (t.items && t.items.some((i) => !i.answered)) await router.push('/session')
  } catch (e) {
    error.value = messageFor(e)
  } finally {
    starting.value = false
  }
}

function onVisibility() {
  if (document.visibilityState === 'visible') void load()
}

onMounted(() => {
  void load()
  document.addEventListener('visibilitychange', onVisibility)
})
onUnmounted(() => document.removeEventListener('visibilitychange', onVisibility))
</script>

<template>
  <main class="page">
    <h1 class="screen-title">Today</h1>
    <p class="date muted">{{ dateLabel }}</p>
    <Skeleton v-if="!today && !error" :lines="3" />
    <section v-if="today" class="card today-card">
      <div class="headline">
        <span class="big serif">{{ state === 'done' ? '✓' : remaining }}</span>
        <span v-if="today.streak > 0" class="streak">🔥 {{ today.streak }}-day streak</span>
      </div>
      <p v-if="state !== 'done' && counts" class="counts muted">{{ counts.reviews }} reviews · {{ counts.learning }} learning</p>
      <div
        v-if="progress"
        class="track"
        role="progressbar"
        :aria-valuenow="progress.done"
        aria-valuemin="0"
        :aria-valuemax="progress.total"
        :aria-label="`${progress.done} of ${progress.total} done`"
      >
        <div class="fill" :style="{ width: `${(progress.done / progress.total) * 100}%` }"></div>
      </div>
      <p v-if="progress" class="answered muted" data-test="answered">
        {{ state === 'done' ? `${progress.done} answered today` : `${progress.done} of ${progress.total} done` }}
      </p>
      <BusyButton v-if="state === 'start'" class="btn-primary action" :busy="starting" busy-label="Starting…" @click="start">Start</BusyButton>
      <button v-else-if="state === 'resume'" type="button" class="btn-primary action" @click="router.push('/session')">
        Resume ({{ unanswered.length }} left)
      </button>
      <p v-else-if="state === 'done'" class="done">Done for today 🎉</p>
    </section>
    <RandomWord v-if="randomWord" :key="randomWord.meaning.id" :word="randomWord.word" :meaning="randomWord.meaning" />
    <template v-if="error">
      <p role="alert" class="error">{{ error }}</p>
      <BusyButton :busy="retrying" busy-label="Retrying…" @click="retry">Retry</BusyButton>
    </template>
  </main>
</template>

<style scoped>
.date { margin: -8px 0 16px; }
.today-card { padding: 16px; }
.headline { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
.big { font-size: 40px; font-weight: 600; line-height: 1.1; color: var(--ink); }
.streak { color: var(--accent-text); font-weight: 600; }
.counts { margin: 2px 0 12px; }
.track { height: 6px; border-radius: 3px; background: var(--track); overflow: hidden; margin-bottom: 16px; }
.fill { height: 100%; background: var(--accent); }
.answered { margin: -10px 0 16px; font-size: 14px; }
.action { width: 100%; }
.done { margin: 0; font-size: 1.5rem; }
</style>
