<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ApiError, apiFetch } from '../api'

interface Health {
  ok: boolean
  version: string
  db: { dailyLearning: number; queueSize: number }
}

const text = ref('Loading…')
const error = ref(false)

async function load() {
  error.value = false
  text.value = 'Loading…'
  try {
    const h = await apiFetch<Health>('/api/health')
    text.value = `version ${h.version} · learning ${h.db.dailyLearning} · queue ${h.db.queueSize}`
  } catch (e) {
    error.value = true
    text.value =
      e instanceof ApiError
        ? e.kind === 'network'
          ? 'Network error'
          : e.kind === 'unauthorized'
            ? 'Not authorized'
            : `Server error (${e.status})`
        : 'Unexpected error'
  }
}

onMounted(load)
</script>

<template>
  <main style="padding: 16px">
    <h1>Gloss</h1>
    <p>{{ text }}</p>
    <button v-if="error" type="button" @click="load">Retry</button>
  </main>
</template>
