<script setup lang="ts">
import type { MeaningForm } from '../wordForm'
import BusyButton from './ui/BusyButton.vue'
import PillGroup from './ui/PillGroup.vue'

defineProps<{ meaning: MeaningForm; index: number; disabled?: boolean; deleting?: boolean; canDiscard?: boolean }>()
defineEmits<{ remove: []; discard: [] }>()

const parts = ['noun', 'verb', 'adjective', 'adverb', 'phrase', 'other']
const options = [{ value: '', label: '—' }, ...parts.map((p) => ({ value: p, label: p }))]
</script>

<template>
  <fieldset class="block card">
    <legend>Meaning {{ index + 1 }}</legend>
    <div class="field">
      <span class="label">Part of speech</span>
      <PillGroup v-model="meaning.partOfSpeech" :options="options" ariaLabel="Part of speech" data-testid="pos" />
    </div>
    <label>
      Description
      <textarea v-model="meaning.description" rows="3" data-testid="description" />
      <small class="muted">Put translation hints in [brackets]</small>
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
      <small class="muted">One example per line</small>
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
      <small class="muted">Comma-separated, e.g. ran, run</small>
    </label>
    <BusyButton
      v-if="meaning.id !== null"
      class="btn-danger"
      :busy="deleting"
      :disabled="disabled"
      busy-label="Deleting…"
      @click="$emit('remove')"
    >
      Delete this meaning
    </BusyButton>
    <button v-else-if="canDiscard" type="button" class="btn-ghost" @click="$emit('discard')">Remove</button>
  </fieldset>
</template>

<style scoped>
.block {
  padding: 12px;
  margin: 0 0 16px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
legend {
  font-family: var(--serif);
  color: var(--ink);
  padding: 0 4px;
}
label,
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-weight: 600;
  color: var(--ink);
}
textarea {
  font-family: inherit;
}
small {
  font-weight: 400;
}
</style>
