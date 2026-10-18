<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ modelValue: string; min: number; max: number; name: string; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const id = computed(() => `stepper-${props.name}`)
const current = computed(() => {
  const n = Number.parseInt(props.modelValue, 10)
  return Number.isNaN(n) ? null : n
})
const atMin = computed(() => current.value !== null && current.value <= props.min)
const atMax = computed(() => current.value !== null && current.value >= props.max)

// A blank or invalid value steps to min, whichever button is pressed.
function step(delta: number) {
  const next = current.value === null ? props.min : Math.min(props.max, Math.max(props.min, current.value + delta))
  emit('update:modelValue', String(next))
}
</script>

<template>
  <div class="stepper">
    <label :for="id">{{ label }}</label>
    <div class="controls">
      <button type="button" :aria-label="`Decrease ${label}`" :disabled="atMin" @click="step(-1)">−</button>
      <input
        :id="id"
        type="number"
        inputmode="numeric"
        :name="name"
        :min="min"
        :max="max"
        :value="modelValue"
        @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
      />
      <button type="button" :aria-label="`Increase ${label}`" :disabled="atMax" @click="step(1)">+</button>
    </div>
  </div>
</template>

<style scoped>
.stepper {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.controls {
  display: flex;
  align-items: center;
  gap: 8px;
}
.controls button {
  min-width: 44px;
  padding: 0;
}
.controls input {
  width: 72px;
  text-align: center;
}
</style>
