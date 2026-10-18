<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import BusyButton from '../components/ui/BusyButton.vue'
import Skeleton from '../components/ui/Skeleton.vue'
import { computeStats } from '../stats'
import { loadWords, wordsState } from '../store/words'
import { getToday } from '../sessionApi'

const streak = ref<number | null>(null)
const streakFailed = ref(false)
const retryingStreak = ref(false)
const retryingWords = ref(false)

async function loadStreak() {
  try {
    streak.value = (await getToday()).streak
    streakFailed.value = false
  } catch {
    streakFailed.value = true
  }
}

async function retryStreak() {
  if (retryingStreak.value) return
  retryingStreak.value = true
  try {
    await loadStreak()
  } finally {
    retryingStreak.value = false
  }
}

async function retryWords() {
  if (retryingWords.value) return
  retryingWords.value = true
  try {
    await loadWords().catch(() => {})
  } finally {
    retryingWords.value = false
  }
}

onMounted(() => {
  void loadStreak()
})

const stats = computed(() => computeStats(wordsState.words))
const tiles = computed(() => [
  { label: 'New', n: stats.value.stages.new, tone: 'new' },
  { label: 'Learning', n: stats.value.stages.learning, tone: 'learning' },
  { label: 'Review', n: stats.value.stages.review, tone: 'review' },
  { label: 'Known', n: stats.value.stages.known, tone: 'known' },
])
</script>

<template>
  <main class="page">
    <h1 class="screen-title">Statistics</h1>
    <p class="streak">
      <template v-if="streakFailed">
        —
        <BusyButton :busy="retryingStreak" busy-label="Retrying…" @click="retryStreak">Retry</BusyButton>
      </template>
      <template v-else-if="streak !== null">🔥 {{ streak }}-day streak</template>
    </p>
    <Skeleton v-if="wordsState.status === 'idle' || wordsState.status === 'loading'" />
    <template v-else-if="wordsState.status === 'error'">
      <p role="alert" class="error">Couldn't load your words.</p>
      <BusyButton :busy="retryingWords" busy-label="Retrying…" @click="retryWords">Retry</BusyButton>
    </template>
    <template v-else>
      <div class="tiles">
        <div v-for="t in tiles" :key="t.label" class="tile card" data-testid="tile">
          <strong class="serif">{{ t.n }}</strong>
          <span><i class="dot" :style="{ background: `var(--stage-${t.tone}-dot)` }" aria-hidden="true"></i>{{ t.label }}</span>
        </div>
      </div>
      <p class="totals">Answered in daily sessions: ✅ {{ stats.totals.correct }} · ❌ {{ stats.totals.wrong }}</p>
      <h2>Most missed</h2>
      <p v-if="stats.mostMissed.length === 0" class="muted">No misses yet.</p>
      <ul v-else class="missed">
        <li v-for="m in stats.mostMissed" :key="m.meaningId" class="card">
          <RouterLink :to="`/words?open=${m.wordId}`">
            <strong class="serif">{{ m.wordText }}</strong>
            <span class="desc serif">{{ m.description }}</span>
            <span class="counts">✗ {{ m.wrongCount }} · ✓ {{ m.correctCount }}</span>
          </RouterLink>
        </li>
      </ul>
    </template>
  </main>
</template>

<style scoped>
.streak { margin: 0 0 16px; color: var(--accent-text); font-weight: 600; }
.tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 16px; }
.tile { display: flex; flex-direction: column; align-items: center; padding: 12px 4px; }
.tile strong { font-size: 28px; font-weight: 600; color: var(--ink); }
.tile span { display: inline-flex; align-items: center; gap: 5px; font-size: 13px; color: var(--ink-soft); }
.dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.totals { color: var(--ink-soft); }
h2 { margin: 24px 0 12px; font-family: var(--serif); font-size: 20px; font-weight: 600; color: var(--ink); }
.missed { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; }
.missed a { display: flex; flex-direction: column; gap: 2px; padding: 12px 16px; min-height: 44px; color: inherit; text-decoration: none; }
.missed strong { font-size: 18px; color: var(--ink); }
.desc { color: var(--ink-soft); }
.counts { color: var(--muted); font-size: 15px; }
</style>
