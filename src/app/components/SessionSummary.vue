<script setup lang="ts">
import { computed } from 'vue'
import type { SummaryResponse } from '../../shared/api'

const props = defineProps<{ summary: SummaryResponse }>()
const emit = defineEmits<{ done: [] }>()

const TRANSITION_COPY = {
  graduated: 'graduated to Review',
  'level-up': 'moved to Level 2',
  'step-up': 'review step up',
  known: 'is now Known',
  'back-to-learning': 'back to Learning',
} as const

const countsLine = computed(() => {
  const { correct, hinted, wrong, almost } = props.summary.counts
  return (
    `✅ ${correct} correct · ❌ ${wrong} wrong` +
    (almost > 0 ? ` · 🟡 ${almost} almost` : '') +
    (hinted > 0 ? ` · 💡 ${hinted} with hint` : '')
  )
})
</script>

<template>
  <section class="summary card">
    <h2 class="title">Session complete</h2>
    <p class="counts">{{ countsLine }}</p>
    <ul v-if="summary.transitions.length" class="transitions">
      <li v-for="t in summary.transitions" :key="t.meaningId">
        <span class="word">{{ t.wordText }}</span> {{ TRANSITION_COPY[t.transition] }}
      </li>
    </ul>
    <p v-if="summary.streak > 0" class="streak">🔥 {{ summary.streak }}-day streak</p>
    <button type="button" class="btn-primary done" @click="emit('done')">Done</button>
  </section>
</template>

<style scoped>
.summary { padding: 20px 16px 16px; }
.title { margin: 0 0 12px; font-family: var(--serif); font-size: 26px; font-weight: 600; color: var(--ink); }
.counts { margin: 0 0 12px; font-size: 1.125rem; color: var(--ink); }
.transitions { margin: 0 0 12px; padding: 0; list-style: none; border-top: 1px solid var(--line); }
.transitions li { padding: 8px 0; border-bottom: 1px solid var(--line); color: var(--ink-soft); }
.word { font-family: var(--serif); color: var(--ink); }
.streak { margin: 0 0 16px; color: var(--accent-text); font-weight: 600; }
.done { width: 100%; }
</style>
