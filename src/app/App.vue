<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { loadWords, startVisibilityRefresh } from './store/words'

let stop: (() => void) | undefined
onMounted(() => {
  void loadWords()
  stop = startVisibilityRefresh()
})
onUnmounted(() => stop?.())
</script>

<template>
  <RouterView />
</template>

<style>
html,
body {
  margin: 0;
  background: #ffffff;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}
#app {
  min-height: 100vh;
  box-sizing: border-box;
  padding-top: env(safe-area-inset-top);
  padding-right: env(safe-area-inset-right);
  padding-bottom: env(safe-area-inset-bottom);
  padding-left: env(safe-area-inset-left);
}
</style>
