<script setup lang="ts">
import { computed, ref } from 'vue'
import { splitDescription } from '../../shared/rules/hints'
import type { Meaning, Word } from '../../shared/types'
import SpeakButton from './cards/SpeakButton.vue'

const props = defineProps<{ word: Word; meaning: Meaning }>()
const shown = ref(false)
const segments = computed(() => splitDescription(props.meaning.description))
</script>

<template>
  <section class="card random-word" data-test="random-word">
    <p class="label">From your list</p>
    <p class="word serif">{{ word.text }} <SpeakButton :text="word.text" /></p>
    <button v-if="!shown" type="button" class="btn-ghost reveal" @click="shown = true">Show meaning</button>
    <template v-else>
      <p v-if="meaning.partOfSpeech" class="pos">{{ meaning.partOfSpeech }}</p>
      <p class="description serif">
        <template v-for="(s, i) in segments" :key="i">
          <template v-if="s.kind === 'text'">{{ s.text }}</template>
          <span v-else class="hint-text">[{{ s.text }}]</span>
        </template>
      </p>
      <ul v-if="meaning.examples.length" class="examples">
        <li v-for="(e, i) in meaning.examples" :key="i">{{ e }}</li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.random-word { margin-top: 16px; padding: 14px 16px; }
.label { margin: 0 0 4px; color: var(--muted); font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
.word { margin: 0; font-size: 22px; color: var(--ink); }
.reveal { width: 100%; margin-top: 10px; }
.pos { margin: 10px 0 4px; color: var(--muted); font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; }
.description { margin: 10px 0 0; font-size: 17px; line-height: 1.35; color: var(--ink); }
.pos + .description { margin-top: 0; }
.hint-text { color: var(--muted); }
.examples { margin: 10px 0 0; padding: 10px 0 0; border-top: 1px solid var(--line); list-style: none; font-family: var(--serif); font-style: italic; color: var(--ink-soft); }
.examples li + li { margin-top: 6px; }
</style>
