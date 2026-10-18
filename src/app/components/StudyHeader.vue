<script setup lang="ts">
defineProps<{ index: number; total: number; label: string }>()
defineEmits<{ close: [] }>()
</script>

<template>
  <header class="study-header">
    <div class="row">
      <button type="button" class="close" aria-label="Close" @click="$emit('close')">✕</button>
      <span class="count">{{ index + 1 }} of {{ total }}</span>
      <span class="label serif">{{ label }}</span>
    </div>
    <div
      class="track"
      role="progressbar"
      aria-label="Progress"
      aria-valuemin="0"
      :aria-valuenow="index"
      :aria-valuemax="total"
    >
      <div class="fill" :style="{ width: total > 0 ? `${(index / total) * 100}%` : '0%' }" />
    </div>
  </header>
</template>

<style scoped>
.study-header {
  max-width: 640px;
  margin: 0 auto;
  padding: 8px 16px 0;
  box-sizing: border-box;
}
.row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.close {
  min-width: 44px;
  padding: 0;
  border: none;
  font-size: 18px;
  color: var(--ink-soft);
}
.count {
  color: var(--muted);
  font-size: 14px;
}
.label {
  margin-left: auto;
  color: var(--accent-text);
  font-size: 16px;
  font-style: italic;
}
.track {
  height: 4px;
  margin-top: 4px;
  border-radius: 2px;
  background: var(--track);
  overflow: hidden;
}
.fill {
  height: 100%;
  background: var(--accent);
  transition: width 0.25s ease;
}
@media (prefers-reduced-motion: reduce) {
  .fill {
    transition: none;
  }
}
</style>
