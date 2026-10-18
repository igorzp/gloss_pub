<script setup lang="ts">
import { computed } from 'vue'
import { splitDescription } from '../../shared/rules/hints'
import { formatDate, stageBadge } from '../format'
import { localDate } from '../api'
import type { Meaning } from '../../shared/types'

const props = defineProps<{ meaning: Meaning }>()
defineEmits<{ (e: 'delete'): void; (e: 'learn-next'): void }>()

const segments = computed(() => splitDescription(props.meaning.description))
const p = computed(() => props.meaning.progress)
const firstStudied = computed(() =>
  p.value.firstStudiedDate ? formatDate(p.value.firstStudiedDate, localDate()) : null,
)
const graduated = computed(() => (p.value.graduatedDate ? formatDate(p.value.graduatedDate, localDate()) : null))
const nextReview = computed(() =>
  (p.value.stage === 'review' || p.value.stage === 'known') && p.value.dueDate
    ? formatDate(p.value.dueDate, localDate())
    : null,
)
</script>

<template>
  <div class="meaning" data-testid="meaning">
    <p class="desc">
      <em v-if="meaning.partOfSpeech" class="pos">{{ meaning.partOfSpeech }}</em>
      <template v-for="(s, i) in segments" :key="i">
        <span v-if="s.kind === 'hint'" class="hint">{{ s.text }}</span>
        <span v-else>{{ s.text }}</span>
      </template>
    </p>
    <p class="meta">
      <span class="badge">{{ stageBadge(p) }}</span>
      <span>✓ {{ p.correctCount }} · ✗ {{ p.wrongCount }}</span>
    </p>
    <p v-if="firstStudied" class="meta">First studied {{ firstStudied }}</p>
    <p v-if="graduated" class="meta">Graduated {{ graduated }}</p>
    <p v-if="nextReview" class="meta">Next review: {{ nextReview }}</p>
    <div class="actions">
      <span v-if="p.stage === 'new' && p.learnNextAt" class="tag">Next up</span>
      <button v-else-if="p.stage === 'new'" type="button" @click="$emit('learn-next')">Learn next</button>
      <button type="button" data-scope="meaning" class="danger" @click="$emit('delete')">Delete</button>
    </div>
  </div>
</template>

<style scoped>
.meaning {
  padding: 8px 0;
  border-top: 1px solid #e5e5ea;
}
p {
  margin: 4px 0;
}
.pos {
  color: #6c6c70;
  margin-right: 6px;
}
.hint {
  color: #6e6e73;
}
.meta {
  display: flex;
  gap: 12px;
  color: #3c3c43;
  font-size: 15px;
}
.tag {
  align-self: center;
  font-weight: 600;
  color: #3c3c43;
}
.badge {
  font-weight: 600;
}
.actions {
  display: flex;
  gap: 8px;
}
</style>
