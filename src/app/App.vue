<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import NavBar from './components/NavBar.vue'
import { loadWords, startVisibilityRefresh } from './store/words'

let stop: (() => void) | undefined
onMounted(() => {
  void loadWords()
  stop = startVisibilityRefresh()
})
onUnmounted(() => stop?.())
</script>

<template>
  <NavBar />
  <RouterView />
</template>
