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
  <section class="summary">
    <h2>Session complete</h2>
    <p class="counts">{{ countsLine }}</p>
    <ul v-if="summary.transitions.length" class="transitions">
      <li v-for="t in summary.transitions" :key="t.meaningId">{{ t.wordText }} {{ TRANSITION_COPY[t.transition] }}</li>
    </ul>
    <p v-if="summary.streak > 0" class="streak">🔥 {{ summary.streak }}-day streak</p>
    <button type="button" class="primary" @click="emit('done')">Done</button>
  </section>
</template>

<style scoped>
.counts { font-size: 1.125rem; }
.transitions { padding-left: 1.25rem; }
.primary { width: 100%; min-height: 44px; }
</style>
