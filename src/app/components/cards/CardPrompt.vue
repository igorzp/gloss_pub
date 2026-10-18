<script setup lang="ts">
import { computed, ref } from 'vue'
import { acceptedForms } from '../../../shared/rules/check'
import { blankExamples } from '../../../shared/rules/blank'
import { splitDescription } from '../../../shared/rules/hints'
import type { Meaning, Word } from '../../../shared/types'

const props = defineProps<{ meaning: Meaning; word: Word; hideHints: boolean }>()
const emit = defineEmits<{ hint: [] }>()

const segments = computed(() => splitDescription(props.meaning.description))
const examples = computed(() => blankExamples(props.meaning.examples, acceptedForms(props.word)))
const revealed = ref<Set<number>>(new Set())
let emitted = false

function reveal(i: number) {
  revealed.value = new Set(revealed.value).add(i)
  if (!emitted) {
    emitted = true
    emit('hint')
  }
}
</script>

<template>
  <div class="prompt card">
    <p v-if="meaning.partOfSpeech" class="pos">{{ meaning.partOfSpeech }}</p>
    <p class="description">
      <template v-for="(s, i) in segments" :key="i">
        <template v-if="s.kind === 'text'">{{ s.text }}</template>
        <span v-else-if="!hideHints" class="hint-text">[{{ s.text }}]</span>
        <button v-else type="button" class="chip" @click="reveal(i)">{{ revealed.has(i) ? '[' + s.text + ']' : 'translation' }}</button>
      </template>
    </p>
    <ul v-if="examples.length" class="examples">
      <li v-for="(e, i) in examples" :key="i">{{ e }}</li>
    </ul>
  </div>
</template>

<style scoped>
.prompt { padding: 16px; box-shadow: 0 3px 10px rgba(60, 40, 20, 0.06); }
.pos { margin: 0 0 6px; color: var(--muted); font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; }
.description { margin: 0 0 12px; font-family: var(--serif); font-size: 20px; line-height: 1.35; color: var(--ink); }
.hint-text { color: var(--muted); }
.examples { margin: 0; padding: 12px 0 0; border-top: 1px solid var(--line); list-style: none; font-family: var(--serif); font-style: italic; color: var(--ink-soft); }
.examples li + li { margin-top: 6px; }
.chip { min-height: 44px; padding: 0 12px; border: 1px dashed var(--muted); border-radius: 999px; background: transparent; color: var(--muted); font-size: 14px; }
</style>
