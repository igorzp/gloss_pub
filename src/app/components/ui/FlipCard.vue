<script setup lang="ts">
defineProps<{ flipped: boolean }>()
</script>

<template>
  <div class="flip">
    <div class="inner" :class="{ flipped }">
      <div class="face front" v-bind="flipped ? { inert: true, 'aria-hidden': 'true' } : {}">
        <slot name="front" />
      </div>
      <div v-if="flipped" class="face back">
        <slot name="back" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.flip {
  perspective: 1000px;
}
.inner {
  display: grid;
  transform-style: preserve-3d;
  transition: transform 300ms ease;
}
.inner.flipped {
  transform: rotateY(180deg);
}
.face {
  grid-area: 1 / 1;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}
/* Firefox only hides a face's back if the face has its own transform. */
.front {
  transform: rotateY(0deg);
}
.back {
  transform: rotateY(180deg);
}
@media (prefers-reduced-motion: reduce) {
  .inner {
    transition: none;
  }
}
</style>
