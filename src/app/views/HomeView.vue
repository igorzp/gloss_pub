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
const unauthorized = ref(false)

function messageFor(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Unexpected error'
  if (e.kind === 'network') return 'Network error'
  if (e.kind === 'unauthorized') return 'Not authorized'
  return `Server error (${e.status})`
}

async function load() {
  error.value = false
  unauthorized.value = false
  text.value = 'Loading…'
  try {
    const h = await apiFetch<Health>('/api/health')
    text.value = `version ${h.version} · learning ${h.db.dailyLearning} · queue ${h.db.queueSize}`
  } catch (e) {
    error.value = true
    unauthorized.value = e instanceof ApiError && e.kind === 'unauthorized'
    text.value = messageFor(e)
  }
}

function reloadPage() {
  location.reload()
}

onMounted(load)
</script>

<template>
  <main style="padding: 16px">
    <h1>Gloss</h1>
    <p>{{ text }}</p>
    <button v-if="unauthorized" type="button" @click="reloadPage">Reload</button>
    <button v-else-if="error" type="button" @click="load">Retry</button>
  </main>
</template>
