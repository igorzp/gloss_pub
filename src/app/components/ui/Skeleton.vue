<script setup lang="ts">
withDefaults(defineProps<{ lines?: number }>(), { lines: 3 })

const widths = [92, 74, 84, 66]
</script>

<template>
  <div role="status" class="skeleton">
    <span class="sr-only">Loading…</span>
    <div v-for="n in lines" :key="n" class="bar" :style="{ width: `${widths[(n - 1) % widths.length]}%` }"></div>
  </div>
</template>

<style scoped>
.skeleton {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 8px 0;
}
.bar {
  height: 16px;
  border-radius: 8px;
  background: var(--track);
  animation: pulse 1.4s ease-in-out infinite;
}
@keyframes pulse {
  50% {
    opacity: 0.45;
  }
}
@media (prefers-reduced-motion: reduce) {
  .bar {
    animation: none;
  }
}
</style>
