<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, apiFetch } from '../api'
import { getToday, startToday } from '../sessionApi'
import type { TodayResponse } from '../../shared/api'

const router = useRouter()
const today = ref<TodayResponse | null>(null)
const error = ref('')
const starting = ref(false)
const version = ref('')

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
    error.value = ''
  } catch (e) {
    if (seq !== loadSeq) return
    error.value = messageFor(e)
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

async function loadVersion() {
  try {
    const h = await apiFetch<{ version?: unknown }>('/api/health')
    version.value = typeof h.version === 'string' ? h.version : ''
  } catch {
    version.value = ''
  }
}

function onVisibility() {
  if (document.visibilityState === 'visible') void load()
}

onMounted(() => {
  void load()
  void loadVersion()
  document.addEventListener('visibilitychange', onVisibility)
})
onUnmounted(() => document.removeEventListener('visibilitychange', onVisibility))
</script>

<template>
  <main class="today">
    <h1>Today</h1>
    <p v-if="!today && !error" class="muted">Loading…</p>
    <template v-if="today">
      <p v-if="today.streak > 0" class="streak">🔥 {{ today.streak }}-day streak</p>
      <p v-if="state !== 'done' && counts" class="counts">{{ counts.reviews }} reviews · {{ counts.learning }} learning</p>
      <button v-if="state === 'start'" type="button" class="primary" :disabled="starting" @click="start">Start</button>
      <button v-else-if="state === 'resume'" type="button" class="primary" @click="router.push('/session')">
        Resume ({{ unanswered.length }} left)
      </button>
      <p v-else-if="state === 'done'" class="done">Done for today 🎉</p>
    </template>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <button v-if="error" type="button" @click="load">Retry</button>
    <footer v-if="version" class="version">version {{ version }}</footer>
  </main>
</template>

<style scoped>
.today { max-width: 640px; margin: 0 auto; padding: 16px; box-sizing: border-box; }
.streak, .counts, .done { font-size: 1.125rem; }
.done { font-size: 1.5rem; }
.primary { width: 100%; min-height: 44px; }
.muted { color: #666; }
.error { color: #b00020; }
.version { margin-top: 2rem; font-size: 12px; color: #8e8e93; }
</style>
