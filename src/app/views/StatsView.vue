<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { computeStats } from '../stats'
import { loadWords, wordsState } from '../store/words'
import { getToday } from '../sessionApi'

const streak = ref<number | null>(null)
const streakFailed = ref(false)

function loadStreak() {
  streakFailed.value = false
  getToday().then(
    (t) => {
      streak.value = t.streak
    },
    () => {
      streakFailed.value = true
    },
  )
}

function retryWords() {
  loadWords().catch(() => {})
}

onMounted(loadStreak)

const stats = computed(() => computeStats(wordsState.words))
const tiles = computed(() => [
  { label: 'New', n: stats.value.stages.new },
  { label: 'Learning', n: stats.value.stages.learning },
  { label: 'Review', n: stats.value.stages.review },
  { label: 'Known', n: stats.value.stages.known },
])
</script>

<template>
  <main class="stats">
    <h1>Statistics</h1>
    <p class="streak">
      <template v-if="streakFailed">
        —
        <button type="button" @click="loadStreak">Retry</button>
      </template>
      <template v-else-if="streak !== null">🔥 {{ streak }}-day streak</template>
    </p>
    <p v-if="wordsState.status === 'idle' || wordsState.status === 'loading'" class="muted">Loading…</p>
    <template v-else-if="wordsState.status === 'error'">
      <p role="alert" class="error">Couldn't load your words.</p>
      <button type="button" @click="retryWords">Retry</button>
    </template>
    <template v-else>
      <div class="tiles">
        <div v-for="t in tiles" :key="t.label" class="tile" data-testid="tile">
          <strong>{{ t.n }}</strong>
          <span>{{ t.label }}</span>
        </div>
      </div>
      <p>Answered in daily sessions: ✅ {{ stats.totals.correct }} · ❌ {{ stats.totals.wrong }}</p>
      <h2>Most missed</h2>
      <p v-if="stats.mostMissed.length === 0" class="muted">No misses yet.</p>
      <ul v-else class="missed">
        <li v-for="m in stats.mostMissed" :key="m.meaningId">
          <RouterLink :to="`/words?open=${m.wordId}`">
            <strong>{{ m.wordText }}</strong>
            <span class="desc">{{ m.description }}</span>
            <span class="counts">✗ {{ m.wrongCount }} · ✓ {{ m.correctCount }}</span>
          </RouterLink>
        </li>
      </ul>
    </template>
  </main>
</template>

<style scoped>
.stats { max-width: 640px; margin: 0 auto; padding: 16px; box-sizing: border-box; }
.tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 1rem; }
.tile { display: flex; flex-direction: column; align-items: center; padding: 12px 4px; border: 1px solid #e5e5ea; border-radius: 8px; }
.tile strong { font-size: 1.5rem; }
.tile span { font-size: 0.8125rem; color: #666; }
.missed { list-style: none; padding: 0; margin: 0; }
.missed li { border-top: 1px solid #e5e5ea; }
.missed a { display: flex; flex-direction: column; gap: 2px; padding: 10px 0; min-height: 44px; color: inherit; text-decoration: none; }
.desc { color: #3c3c43; }
.counts { color: #666; font-size: 0.9375rem; }
.muted { color: #666; }
.error { color: #b00020; }
</style>
