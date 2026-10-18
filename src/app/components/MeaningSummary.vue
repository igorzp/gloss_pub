<script setup lang="ts">
import { computed } from 'vue'
import BusyButton from './ui/BusyButton.vue'
import { splitDescription } from '../../shared/rules/hints'
import { formatDate, stageBadge, stageTone } from '../format'
import { localDate } from '../api'
import type { Meaning } from '../../shared/types'

const props = defineProps<{ meaning: Meaning; busy?: 'delete' | 'learn-next' | null }>()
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
      <span class="badge" :class="`tone-${stageTone(p)}`">{{ stageBadge(p) }}</span>
      <span>✓ {{ p.correctCount }} · ✗ {{ p.wrongCount }}</span>
    </p>
    <p v-if="firstStudied" class="meta">First studied {{ firstStudied }}</p>
    <p v-if="graduated" class="meta">Graduated {{ graduated }}</p>
    <p v-if="nextReview" class="meta">Next review: {{ nextReview }}</p>
    <div class="actions">
      <span v-if="p.stage === 'new' && p.learnNextAt" class="tag">Next up</span>
      <BusyButton
        v-else-if="p.stage === 'new'"
        class="btn-ghost"
        :busy="busy === 'learn-next'"
        :disabled="busy === 'delete'"
        busy-label="Adding…"
        @click="$emit('learn-next')"
      >Learn next</BusyButton>
      <BusyButton
        data-scope="meaning"
        class="btn-danger"
        :busy="busy === 'delete'"
        :disabled="busy === 'learn-next'"
        busy-label="Deleting…"
        @click="$emit('delete')"
      >Delete</BusyButton>
    </div>
  </div>
</template>

<style scoped>
.meaning {
  padding: 10px 0;
  border-top: 1px solid var(--line);
}
p {
  margin: 4px 0;
}
.desc {
  font-family: var(--serif);
  color: var(--ink);
}
.pos {
  color: var(--ink-soft);
  margin-right: 6px;
}
.hint {
  color: var(--muted);
}
.meta {
  display: flex;
  gap: 12px;
  color: var(--ink-soft);
  font-size: 15px;
}
.tag {
  align-self: center;
  font-weight: 600;
  color: var(--ink-soft);
}
.badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
}
.tone-new { background: var(--stage-new-bg); color: var(--stage-new-fg); }
.tone-learning { background: var(--stage-learning-bg); color: var(--stage-learning-fg); }
.tone-review { background: var(--stage-review-bg); color: var(--stage-review-fg); }
.tone-known { background: var(--stage-known-bg); color: var(--stage-known-fg); }
.actions {
  display: flex;
  gap: 8px;
  margin-top: 6px;
}
</style>
