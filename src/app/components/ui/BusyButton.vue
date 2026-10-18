<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ busy?: boolean; busyLabel: string; disabled?: boolean; type?: 'button' | 'submit' }>(), {
  busy: false,
  disabled: false,
  type: 'button',
})

const el = ref<HTMLButtonElement | null>(null)
const minWidth = ref<string | undefined>()

// Keep the idle width while the longer or shorter busy label shows, so the layout does not jump.
watch(
  () => props.busy,
  async (busy, was) => {
    if (busy && !was && el.value) minWidth.value = `${el.value.offsetWidth}px`
    if (!busy) {
      await nextTick()
      minWidth.value = undefined
    }
  },
  { flush: 'pre' },
)
</script>

<template>
  <button ref="el" :type="type" :disabled="disabled || busy" :aria-busy="busy ? 'true' : undefined" :style="{ minWidth }">
    <template v-if="busy">
      <span class="spinner" aria-hidden="true"></span>
      <span>{{ busyLabel }}</span>
    </template>
    <slot v-else />
  </button>
</template>

<style scoped>
.spinner {
  width: 16px;
  height: 16px;
  box-sizing: border-box;
  flex: none;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .spinner {
    animation: none;
  }
}
</style>
