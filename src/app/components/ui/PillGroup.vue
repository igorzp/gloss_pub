<script setup lang="ts" generic="T extends string">
defineProps<{ modelValue: T; options: Array<{ value: T; label: string }>; ariaLabel: string }>()
defineEmits<{ 'update:modelValue': [value: T] }>()
</script>

<template>
  <div role="group" :aria-label="ariaLabel" class="pills">
    <button
      v-for="o in options"
      :key="o.value"
      type="button"
      class="pill"
      :class="{ selected: o.value === modelValue }"
      :aria-pressed="o.value === modelValue"
      @click="$emit('update:modelValue', o.value)"
    >
      {{ o.label }}
    </button>
  </div>
</template>

<style scoped>
.pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.pill {
  border-radius: 999px;
}
.pill.selected {
  background: var(--accent-strong);
  border-color: var(--accent-strong);
  color: var(--accent-ink);
  font-weight: 600;
}
</style>
