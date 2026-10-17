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
  <div class="prompt">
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
.pos { color: #666; font-style: italic; margin: 0 0 0.25rem; }
.description { font-size: 1.125rem; margin: 0 0 0.5rem; }
.examples { margin: 0 0 1rem; padding-left: 1.25rem; }
.chip { min-height: 44px; padding: 0 0.75rem; }
</style>
