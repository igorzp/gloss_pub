<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { ApiError, apiFetch } from '../api'
import { updateSettings } from '../settingsApi'
import { speak } from '../speech'
import { englishVoices, getStoredVoice, onVoicesChanged, setStoredVoice } from '../voices'
import { loadWords, setSettings, wordsState } from '../store/words'

const DAILY_MSG = 'Learning cards per day must be a whole number from 1 to 50'
const QUEUE_MSG = 'Learning queue size must be a whole number from 1 to 100'

const daily = ref('')
const queue = ref('')
const dailyError = ref('')
const queueError = ref('')
const saveError = ref('')
const saved = ref(false)
const saving = ref(false)
let filled = false

function prefill() {
  const s = wordsState.settings
  if (!s || filled) return
  filled = true
  daily.value = String(s.dailyLearning)
  queue.value = String(s.queueSize)
}
prefill()

watch(() => wordsState.settings, prefill)

function parse(raw: string, max: number): number | null {
  const t = raw.trim()
  if (!/^\d+$/.test(t)) return null
  const n = Number(t)
  return n >= 1 && n <= max ? n : null
}

async function save() {
  if (saving.value) return
  saved.value = false
  saveError.value = ''
  const d = parse(String(daily.value), 50)
  const q = parse(String(queue.value), 100)
  dailyError.value = d === null ? DAILY_MSG : ''
  queueError.value = q === null ? QUEUE_MSG : ''
  if (d === null || q === null) return
  saving.value = true
  try {
    const r = await updateSettings({ dailyLearning: d, queueSize: q })
    setSettings(r.settings)
    saved.value = true
  } catch (e) {
    const body = e instanceof ApiError && e.status === 400 ? (e.body as { error?: string; issues?: unknown }) : undefined
    if (body?.error === 'validation' && Array.isArray(body.issues)) {
      saveError.value = body.issues
        .map((i) => (typeof i === 'string' ? i : [(i as { path?: unknown }).path, (i as { message?: unknown }).message].filter((x) => typeof x === 'string' && x).join(': ')))
        .join('; ')
    } else if (e instanceof ApiError && e.kind === 'network') {
      saveError.value = "Couldn't save — check your connection"
    } else {
      saveError.value = "Couldn't save"
    }
    if (!saveError.value) saveError.value = "Couldn't save"
  } finally {
    saving.value = false
  }
}

const speechAvailable = typeof globalThis.speechSynthesis !== 'undefined' && !!globalThis.speechSynthesis
const voices = ref<SpeechSynthesisVoice[]>(englishVoices())
const selected = ref('')
function syncSelected() {
  const stored = getStoredVoice()
  selected.value = stored && voices.value.some((v) => v.voiceURI === stored) ? stored : ''
}
syncSelected()
function refreshVoices() {
  voices.value = englishVoices()
  syncSelected()
}
let off: () => void = () => {}
let timer: ReturnType<typeof setTimeout> | undefined
onMounted(() => {
  off = onVoicesChanged(refreshVoices)
  // iOS can populate voices without firing voiceschanged.
  timer = setTimeout(refreshVoices, 500)
})
onUnmounted(() => {
  off()
  clearTimeout(timer)
})

function onSelect() {
  setStoredVoice(selected.value || null)
}
function testVoice() {
  speak('Hello, this is Gloss')
}

const version = ref('')
onMounted(async () => {
  try {
    const h = await apiFetch<{ version?: unknown }>('/api/health')
    version.value = typeof h.version === 'string' ? h.version : ''
  } catch {
    version.value = ''
  }
})
</script>

<template>
  <main class="settings">
    <h1>Settings</h1>

    <section>
      <h2>Daily session</h2>
      <p v-if="!wordsState.settings && wordsState.status !== 'error'" class="muted">Loading…</p>
      <template v-else-if="!wordsState.settings">
        <p role="alert" class="error">Couldn't load your words.</p>
        <button type="button" @click="loadWords().catch(() => {})">Retry</button>
      </template>
      <form v-else novalidate @submit.prevent="save">
        <label>
          Learning cards per day
          <input v-model="daily" name="dailyLearning" type="number" inputmode="numeric" min="1" max="50" @input="saved = false" />
        </label>
        <p v-if="dailyError" role="alert" class="error">{{ dailyError }}</p>
        <label>
          Learning queue size
          <input v-model="queue" name="queueSize" type="number" inputmode="numeric" min="1" max="100" @input="saved = false" />
        </label>
        <p v-if="queueError" role="alert" class="error">{{ queueError }}</p>
        <p class="muted">Changes apply from the next session.</p>
        <button type="submit" class="primary" :disabled="saving">Save</button>
        <p v-if="saved" role="status" class="saved">Saved</p>
        <p v-if="saveError" role="alert" class="error">{{ saveError }}</p>
      </form>
    </section>

    <section>
      <h2>Pronunciation</h2>
      <p v-if="!speechAvailable" class="muted">Speech isn't available on this device.</p>
      <template v-else>
        <label>
          Voice
          <select v-model="selected" @change="onSelect" @focus="refreshVoices" @pointerdown="refreshVoices">
            <option value="">Device default</option>
            <option v-for="v in voices" :key="v.voiceURI" :value="v.voiceURI">{{ v.name }} ({{ v.lang }})</option>
          </select>
        </label>
        <button type="button" @click="testVoice">Test voice</button>
      </template>
    </section>

    <section>
      <h2>About</h2>
      <p v-if="version" class="muted">version {{ version }}</p>
    </section>
  </main>
</template>

<style scoped>
.settings { max-width: 640px; margin: 0 auto; padding: 16px; box-sizing: border-box; }
label { display: block; margin: 12px 0 4px; }
input, select { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; }
.primary { width: 100%; margin-top: 8px; }
.muted { color: #666; }
.error { color: #b00020; }
.saved { color: #1a7f37; }
</style>
