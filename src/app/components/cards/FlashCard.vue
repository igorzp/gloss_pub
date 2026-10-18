<script setup lang="ts">
import { ref } from 'vue'
import type { Meaning, Word } from '../../../shared/types'
import FlipCard from '../ui/FlipCard.vue'
import CardPrompt from './CardPrompt.vue'
import SpeakButton from './SpeakButton.vue'

defineProps<{ meaning: Meaning; word: Word; words: Word[] }>()
const emit = defineEmits<{ done: [{ knew: boolean }] }>()
const flipped = ref(false)
</script>

<template>
  <FlipCard :flipped="flipped">
    <template #front>
      <CardPrompt :meaning="meaning" :word="word" :hide-hints="false" />
      <button type="button" class="btn-primary full" @click="flipped = true">Show word</button>
    </template>
    <template #back>
      <div class="card answer-card">
        <p class="answer"><strong>{{ word.text }}</strong> <SpeakButton :text="word.text" /></p>
        <div class="row">
          <button type="button" class="btn-primary" @click="emit('done', { knew: true })">Knew it</button>
          <button type="button" class="btn-ghost" @click="emit('done', { knew: false })">Didn't</button>
        </div>
      </div>
    </template>
  </FlipCard>
</template>

<style scoped>
.full { width: 100%; margin-top: 14px; }
.answer-card { padding: 16px; text-align: center; }
.answer { margin: 8px 0 16px; font-family: var(--serif); font-size: 30px; color: var(--ink); }
.row { display: flex; gap: 8px; }
.row button { flex: 1; }
</style>
