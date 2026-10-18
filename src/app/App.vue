<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import TabBar from './components/TabBar.vue'
import { chrome } from './chrome'
import { loadWords, startVisibilityRefresh } from './store/words'

let stop: (() => void) | undefined
onMounted(() => {
  void loadWords()
  stop = startVisibilityRefresh()
})
onUnmounted(() => stop?.())
</script>

<template>
  <div class="shell" :class="{ studying: chrome.studying }">
    <RouterView />
    <TabBar v-if="!chrome.studying" />
  </div>
</template>
