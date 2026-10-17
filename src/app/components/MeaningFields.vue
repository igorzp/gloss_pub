<script setup lang="ts">
import type { MeaningForm } from '../wordForm'

defineProps<{ meaning: MeaningForm; index: number; disabled?: boolean; canDiscard?: boolean }>()
defineEmits<{ remove: []; discard: [] }>()

const parts = ['noun', 'verb', 'adjective', 'adverb', 'phrase', 'other']
</script>

<template>
  <fieldset class="block">
    <legend>Meaning {{ index + 1 }}</legend>
    <label>
      Part of speech
      <select v-model="meaning.partOfSpeech" data-testid="pos">
        <option value="">—</option>
        <option v-for="p in parts" :key="p" :value="p">{{ p }}</option>
      </select>
    </label>
    <label>
      Description
      <textarea v-model="meaning.description" rows="3" data-testid="description" />
      <small>Put translation hints in [brackets]</small>
    </label>
    <label>
      Examples
      <textarea
        v-model="meaning.examplesText"
        rows="3"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        data-testid="examples"
      />
      <small>One example per line</small>
    </label>
    <label>
      Also accept
      <input
        v-model="meaning.alsoAcceptText"
        type="text"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        data-testid="also-accept"
      />
      <small>Comma-separated, e.g. ran, run</small>
    </label>
    <button v-if="meaning.id !== null" type="button" class="danger" :disabled="disabled" @click="$emit('remove')">
      Delete this meaning
    </button>
    <button v-else-if="canDiscard" type="button" @click="$emit('discard')">Remove</button>
  </fieldset>
</template>

<style scoped>
.block {
  border: 1px solid #e5e5ea;
  border-radius: 8px;
  padding: 12px;
  margin: 0 0 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-weight: 600;
}
label small {
  font-weight: 400;
  color: #6e6e73;
}
textarea {
  font-size: 16px;
  font-family: inherit;
}
.danger {
  color: #c00;
}
</style>
