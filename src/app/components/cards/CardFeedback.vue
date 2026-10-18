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
  }>(),
  { showHintNote: true },
)

const text = computed(() => {
  if (props.result === 'correct') return props.usedHint && props.showHintNote ? '✅ Correct (hint used — not counted)' : '✅ Correct'
  if (props.result === 'almost') return `Almost — it's spelled "${props.almostForm ?? props.word.text}"`
  return `The answer is "${props.word.text}"`
})
</script>

<template>
  <div class="feedback">
    <p data-testid="feedback" :class="['result', result]">{{ text }}</p>
    <p class="word"><strong>{{ word.text }}</strong> <SpeakButton :text="word.text" /></p>
    <p v-if="note" class="note">{{ note }}</p>
    <slot />
  </div>
</template>

<style scoped>
.feedback { margin-top: 1rem; }
.result { font-size: 1.125rem; font-weight: 600; }
.result.correct { color: #1e7b34; }
.result.almost { color: #9a6700; }
.result.wrong { color: #b00020; }
.note { color: #666; }
</style>
