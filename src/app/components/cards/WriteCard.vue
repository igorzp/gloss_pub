<script setup lang="ts">
import { computed, ref } from 'vue'
import { checkWritten, acceptedForms } from '../../../shared/rules/check'
import { writeHints } from '../../../shared/rules/hints'
import { pickPrompt } from '../../../shared/rules/prompt'
import type { PromptKind, PromptVariant } from '../../../shared/rules/prompt'
import type { Meaning, Word } from '../../../shared/types'
import { feedbackExample, type CardAnswer } from './answer'
import CardPrompt from './CardPrompt.vue'

const props = defineProps<{
  meaning: Meaning
  word: Word
  words: Word[]
  rng?: () => number
  varyPrompt?: boolean
  previousPromptKind?: PromptKind | null
}>()
const emit = defineEmits<{ answer: [CardAnswer] }>()

const variant: PromptVariant = props.varyPrompt
  ? pickPrompt(props.meaning, acceptedForms(props.word), props.words, props.rng ?? Math.random, props.previousPromptKind)
  : { kind: 'description' }
const example = feedbackExample(props.meaning, variant)
const hints = computed(() => writeHints(props.word.text, props.meaning.description))
// A translation prompt already shows the translation, so it isn't offered as a hint.
const translationHint = computed(() => (variant.kind === 'translation' ? null : hints.value.translation))
const maxHints = computed(() => (translationHint.value ? 3 : 2))
const shown = ref(0)
const promptHint = ref(false)
const value = ref('')
const locked = ref(false)
const anotherWord = ref(false)

const usedHint = computed(() => promptHint.value || shown.value > 0)
const empty = computed(() => value.value.trim() === '')

const hintWord = computed(() => {
  const h = hints.value
  if (shown.value === 1) return `Starts with ${h.firstLetter}`
  return `${h.lengthPattern} · ${h.letterCount} ${h.letterCount === 1 ? 'letter' : 'letters'}`
})

function submit() {
  if (locked.value || empty.value) return
  checkAnswer()
}

// Keep the mounted prompt and hint state for both local and server retries.
function retryAnotherWord() {
  locked.value = false
  anotherWord.value = true
  value.value = ''
}
defineExpose({ retryAnotherWord })

function checkAnswer() {
  const local = checkWritten(value.value, props.meaning, props.words)
  if (local.kind === 'another-word') return retryAnotherWord()
  anotherWord.value = false
  locked.value = true
  emit('answer', { mode: 'write', promptKind: variant.kind, example, rawAnswer: value.value, usedHint: usedHint.value, local })
}

// Giving up is a wrong answer with nothing written; Enter on an empty field does not do it.
function giveUp() {
  if (locked.value) return
  value.value = ''
  checkAnswer()
}
</script>

<template>
  <div class="write">
    <CardPrompt :meaning="meaning" :word="word" :hide-hints="true" :variant="variant" @hint="promptHint = true" />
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
      <p v-if="shown >= 1" class="hint-word">{{ hintWord }}</p>
      <p v-if="shown >= 3 && translationHint" class="hint-translation">Translation: {{ translationHint }}</p>
      <div class="row">
        <button type="button" class="btn-ghost hint-btn" :disabled="locked || shown >= maxHints" @click="shown++">
          {{ shown === 0 ? 'Hint' : `Hint ${shown}/${maxHints}` }}
        </button>
        <button v-if="empty" type="button" class="btn-primary check-btn" :disabled="locked" @click="giveUp">I don't know</button>
        <button v-else type="submit" class="btn-primary check-btn" :disabled="locked">Check</button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.write > :first-child { margin-bottom: 14px; }
input { width: 100%; margin-bottom: 8px; font-family: var(--serif); border-color: var(--accent); }
.notice { margin: 0 0 8px; color: var(--ink-soft); }
.hint-word, .hint-translation { margin: 0 0 8px; color: var(--ink-soft); font-family: var(--serif); }
.row { display: flex; gap: 8px; margin-top: 10px; }
.hint-btn { flex: 1; }
.check-btn { flex: 2; }
</style>
