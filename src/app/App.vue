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
button,
.btn,
input,
select,
textarea {
  font: inherit;
  font-size: 16px;
}
button,
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 14px;
  box-sizing: border-box;
  border: 1px solid #c7c7cc;
  border-radius: 8px;
  background: #f2f2f7;
  color: #1c1c1e;
  text-decoration: none;
}
button.danger {
  color: #b00020;
}
select {
  min-height: 44px;
}
input {
  min-height: 44px;
  padding: 0 10px;
  box-sizing: border-box;
  border: 1px solid #c7c7cc;
  border-radius: 8px;
}
</style>
