<script setup lang="ts">
import { ref } from 'vue'
import { acceptedForms, checkChoice } from '../../../shared/rules/check'
import { chooseOptions } from '../../../shared/rules/choose'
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
const options = chooseOptions(props.meaning, props.words, props.rng ?? Math.random)
if (!options) console.warn('ChooseCard: not enough words to build options')

const usedHint = ref(false)
const locked = ref(false)
const chosen = ref<number | null>(null)

function pick(id: number) {
  if (locked.value) return
  locked.value = true
  chosen.value = id
  emit('answer', {
    mode: 'choose', promptKind: variant.kind,
    example,
    chosenWordId: id,
    usedHint: usedHint.value,
    local: checkChoice(id, props.meaning),
  })
}
</script>

<template>
  <div v-if="options" class="choose">
    <CardPrompt :meaning="meaning" :word="word" :hide-hints="true" :variant="variant" @hint="usedHint = true" />
    <button
      v-for="o in options"
      :key="o.id"
      type="button"
      class="option btn-ghost"
      :disabled="locked && chosen !== o.id"
      :aria-pressed="chosen === o.id"
      @click="pick(o.id)"
    >{{ o.text }}</button>
  </div>
</template>

<style scoped>
.choose { display: flex; flex-direction: column; gap: 8px; }
.choose > :first-child { margin-bottom: 6px; }
.option { width: 100%; background: var(--card); color: var(--ink); text-align: center; overflow-wrap: anywhere; }
.option[aria-pressed='true'] { border-color: var(--accent); }
</style>
