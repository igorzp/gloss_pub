<script setup lang="ts">
import { computed } from 'vue'
import SpeakButton from './SpeakButton.vue'
import type { AnswerResult, Word } from '../../../shared/types'

const props = withDefaults(
  defineProps<{
    result: AnswerResult
    usedHint: boolean
    almostForm: string | null
    description: string
    example: string | null
    submitted: string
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
    <p v-if="result !== 'correct' && submitted.trim()" class="submission">Your answer was “{{ submitted }}”</p>
    <p class="word"><strong>{{ word.text }}</strong> <SpeakButton :text="word.text" /></p>
    <p class="description">{{ description }}</p>
    <p v-if="example" class="example">{{ example }}</p>
    <p v-if="note" class="note">{{ note }}</p>
    <p v-if="progress" class="progress-line" data-testid="progress-line">{{ progress }}</p>
  </div>
</template>

<style scoped>
.feedback { padding: 16px; text-align: center; overflow-wrap: anywhere; }
.result { margin: 0; font-size: 1.125rem; font-weight: 600; }
.word { margin: 8px 0 4px; font-family: var(--serif); font-size: 30px; color: var(--ink); }
.submission { margin: 6px 0 0; color: var(--ink-soft); white-space: pre-wrap; }
.description, .example { margin: 8px 0 0; font-family: var(--serif); font-size: 20px; line-height: 1.35; }
.example { font-size: 18px; font-style: italic; color: var(--ink-soft); }
.note { margin: 10px 0 0; color: var(--ink-soft); }
.progress-line { margin: 10px 0 0; color: var(--ink-soft); font-size: 14px; }
.result-correct { background: var(--result-correct-bg); border-color: var(--result-correct-border); }
.result-almost { background: var(--result-almost-bg); border-color: var(--result-almost-border); }
.result-wrong { background: var(--result-wrong-bg); border-color: var(--result-wrong-border); }
.result.correct { color: var(--result-correct-fg); }
.result.almost { color: var(--result-almost-fg); }
.result.wrong { color: var(--result-wrong-fg); }
</style>
