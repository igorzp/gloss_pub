<script setup lang="ts">
import { ref } from 'vue'
import type { Meaning, Word } from '../../../shared/types'
import FlipCard from '../ui/FlipCard.vue'
import CardPrompt from './CardPrompt.vue'
import SpeakButton from './SpeakButton.vue'

defineProps<{ meaning: Meaning; word: Word; words: Word[] }>()
// The view renders Knew it / Didn't in its pinned bottom bar once the word is shown.
const emit = defineEmits<{ shown: [] }>()
const flipped = ref(false)

function show() {
  flipped.value = true
  emit('shown')
}
</script>

<template>
  <FlipCard :flipped="flipped">
    <template #front>
      <CardPrompt :meaning="meaning" :word="word" :hide-hints="false" />
      <p class="nudge muted">Think of the word first, then check.</p>
      <button type="button" class="btn-primary full" @click="show">Show word</button>
    </template>
    <template #back>
      <div class="card answer-card">
        <p class="answer"><strong>{{ word.text }}</strong> <SpeakButton :text="word.text" /></p>
      </div>
    </template>
  </FlipCard>
</template>

<style scoped>
.nudge { margin: 14px 0 0; text-align: center; font-size: 14px; }
.full { width: 100%; margin-top: 10px; }
.answer-card { padding: 16px; text-align: center; }
.answer { margin: 8px 0; font-family: var(--serif); font-size: 30px; color: var(--ink); }
</style>
