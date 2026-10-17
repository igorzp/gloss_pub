<script setup lang="ts">
import { speak } from '../../speech'

defineProps<{ text: string }>()

const available = typeof globalThis.speechSynthesis !== 'undefined'

// Must stay synchronous: iOS only allows speech inside the user gesture.
function onClick(text: string) {
  speak(text)
}
</script>

<template>
  <button v-if="available" type="button" class="speak" aria-label="Pronounce" @click="onClick(text)">🔊</button>
</template>
