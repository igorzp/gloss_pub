<script setup lang="ts">
import { ref } from 'vue'
import type { Meaning, Word } from '../../../shared/types'
import CardPrompt from './CardPrompt.vue'
import SpeakButton from './SpeakButton.vue'

defineProps<{ meaning: Meaning; word: Word; words: Word[] }>()
const emit = defineEmits<{ done: [{ knew: boolean }] }>()
const flipped = ref(false)
</script>

<template>
  <div class="card">
    <CardPrompt :meaning="meaning" :word="word" :hide-hints="false" />
    <button v-if="!flipped" type="button" class="full" @click="flipped = true">Show word</button>
    <template v-else>
      <p class="answer"><strong>{{ word.text }}</strong> <SpeakButton :text="word.text" /></p>
      <div class="row">
        <button type="button" @click="emit('done', { knew: true })">Knew it</button>
        <button type="button" @click="emit('done', { knew: false })">Didn't</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.full { width: 100%; min-height: 44px; }
.row { display: flex; gap: 0.5rem; }
.row button { flex: 1; min-height: 44px; }
.answer { font-size: 1.5rem; }
</style>
