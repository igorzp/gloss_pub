<script setup lang="ts">
import { computed } from 'vue'
import SpeakButton from './SpeakButton.vue'
import type { AnswerResult, Word } from '../../../shared/types'

const props = withDefaults(
  defineProps<{
    result: AnswerResult
    usedHint: boolean
    almostForm: string | null
    word: Word
    note: string | null
    showHintNote?: boolean
    progress?: string | null
  }>(),
  { showHintNote: true, progress: null },
)

const text = computed(() => {
  if (props.result === 'correct') return props.usedHint && props.showHintNote ? '✅ Correct (hint used — not counted)' : '✅ Correct'
  if (props.result === 'almost') return `Almost — it's spelled "${props.almostForm ?? props.word.text}"`
  return `The answer is "${props.word.text}"`
})
</script>

<template>
  <div :class="['feedback', 'card', `result-${result}`]">
    <p data-testid="feedback" :class="['result', result]">{{ text }}</p>
    <p class="word"><strong>{{ word.text }}</strong> <SpeakButton :text="word.text" /></p>
    <p v-if="note" class="note">{{ note }}</p>
    <p v-if="progress" class="progress-line" data-testid="progress-line">{{ progress }}</p>
    <div class="card-actions"><slot /></div>
  </div>
</template>

<style scoped>
.feedback { padding: 16px; text-align: center; }
.result { margin: 0; font-size: 1.125rem; font-weight: 600; }
.word { margin: 8px 0 4px; font-family: var(--serif); font-size: 30px; color: var(--ink); }
.note { margin: 0; color: var(--ink-soft); }
.progress-line { margin: 10px 0 0; color: var(--muted); font-size: 14px; }
.result-correct { background: var(--result-correct-bg); border-color: var(--result-correct-border); }
.result-almost { background: var(--result-almost-bg); border-color: var(--result-almost-border); }
.result-wrong { background: var(--result-wrong-bg); border-color: var(--result-wrong-border); }
.result.correct { color: var(--result-correct-fg); }
.result.almost { color: var(--result-almost-fg); }
.result.wrong { color: var(--result-wrong-fg); }
.card-actions {
  position: sticky;
  bottom: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 0 env(safe-area-inset-bottom);
}
.card-actions:empty { display: none; }
</style>
