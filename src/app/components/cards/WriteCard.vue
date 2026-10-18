<script setup lang="ts">
import { computed, ref } from 'vue'
import { checkWritten } from '../../../shared/rules/check'
import type { CheckResult } from '../../../shared/rules/check'
import { writeHints } from '../../../shared/rules/hints'
import type { Meaning, Word } from '../../../shared/types'
import CardPrompt from './CardPrompt.vue'

const props = defineProps<{ meaning: Meaning; word: Word; words: Word[] }>()
const emit = defineEmits<{
  answer: [{ mode: 'write'; rawAnswer: string; usedHint: boolean; local: CheckResult }]
}>()

const hints = computed(() => writeHints(props.word.text, props.meaning.description))
const maxHints = computed(() => (hints.value.translation ? 3 : 2))
const shown = ref(0)
const promptHint = ref(false)
const value = ref('')
const locked = ref(false)
const anotherWord = ref(false)

const usedHint = computed(() => promptHint.value || shown.value > 0)

function submit() {
  if (locked.value || value.value.trim() === '') return
  const local = checkWritten(value.value, props.meaning, props.words)
  if (local.kind === 'another-word') {
    anotherWord.value = true
    value.value = ''
    return
  }
  anotherWord.value = false
  locked.value = true
  emit('answer', { mode: 'write', rawAnswer: value.value, usedHint: usedHint.value, local })
}
</script>

<template>
  <div class="write">
    <CardPrompt :meaning="meaning" :word="word" :hide-hints="true" @hint="promptHint = true" />
    <form @submit.prevent="submit">
      <input
        v-model="value"
        type="text"
        :readonly="locked"
        maxlength="200"
        autocomplete="off"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="done"
        aria-label="Your answer"
      />
      <p v-if="anotherWord" class="notice" role="status">That's another word from your list. Which one is it?</p>
      <p v-if="shown >= 1" class="hint-first">{{ hints.firstLetter }}</p>
      <p v-if="shown >= 2" class="hint-length">{{ hints.lengthPattern }}</p>
      <p v-if="shown >= 3" class="hint-translation">{{ hints.translation }}</p>
      <div class="row">
        <button type="button" class="btn-ghost hint-btn" :disabled="locked || shown >= maxHints" @click="shown++">Hint</button>
        <button type="submit" class="btn-primary check-btn" :disabled="locked || value.trim() === ''">Check</button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.write > :first-child { margin-bottom: 14px; }
input { width: 100%; margin-bottom: 8px; font-family: var(--serif); border-color: var(--accent); }
.notice { margin: 0 0 8px; color: var(--ink-soft); }
.hint-first, .hint-length, .hint-translation { margin: 0 0 8px; color: var(--ink-soft); font-family: var(--serif); }
.row { display: flex; gap: 8px; margin-top: 10px; }
.hint-btn { flex: 1; }
.check-btn { flex: 2; }
</style>
