<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import BusyButton from '../components/ui/BusyButton.vue'
import NumberStepper from '../components/ui/NumberStepper.vue'
import Skeleton from '../components/ui/Skeleton.vue'
import { ApiError, apiFetch } from '../api'
import { updateSettings } from '../settingsApi'
import { speak } from '../speech'
import { englishVoices, getStoredVoice, onVoicesChanged, setStoredVoice } from '../voices'
import { loadWords, setSettings, wordsState } from '../store/words'

const DAILY_MSG = 'Learning cards per day must be a whole number from 1 to 50'
const QUEUE_MSG = 'Learning queue size must be a whole number from 1 to 100'

const daily = ref('')
const queue = ref('')
const shuffleSession = ref(true)
const varyPrompt = ref(true)
const dailyError = ref('')
const queueError = ref('')
const saveError = ref('')
const saved = ref(false)
const saving = ref(false)
const retrying = ref(false)
let filled = false

function prefill() {
  const s = wordsState.settings
  if (!s || filled) return
  filled = true
  daily.value = String(s.dailyLearning)
  queue.value = String(s.queueSize)
  shuffleSession.value = s.shuffleSession
  varyPrompt.value = s.varyPrompt
}
prefill()

watch(() => wordsState.settings, prefill)

async function retryLoad() {
  if (retrying.value) return
  retrying.value = true
  try {
    await loadWords().catch(() => {})
  } finally {
    retrying.value = false
  }
}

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
    const r = await updateSettings({
      dailyLearning: d,
      queueSize: q,
      shuffleSession: shuffleSession.value,
      varyPrompt: varyPrompt.value,
    })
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
  <main class="page">
    <h1 class="screen-title">Settings</h1>

    <section class="card">
      <h2>Daily session</h2>
      <Skeleton v-if="!wordsState.settings && wordsState.status !== 'error'" :lines="2" />
      <template v-else-if="!wordsState.settings">
        <p role="alert" class="error">Couldn't load your words.</p>
        <BusyButton :busy="retrying" busy-label="Retrying…" @click="retryLoad">Retry</BusyButton>
      </template>
      <form v-else novalidate @submit.prevent="save">
        <NumberStepper v-model="daily" name="dailyLearning" label="Learning cards per day" :min="1" :max="50" @update:model-value="saved = false" />
        <p v-if="dailyError" role="alert" class="error">{{ dailyError }}</p>
        <NumberStepper v-model="queue" name="queueSize" label="Learning queue size" :min="1" :max="100" @update:model-value="saved = false" />
        <p v-if="queueError" role="alert" class="error">{{ queueError }}</p>
        <label class="switch">
          <input v-model="shuffleSession" type="checkbox" name="shuffleSession" @change="saved = false" />
          Shuffle the daily session
        </label>
        <label class="switch">
          <input v-model="varyPrompt" type="checkbox" name="varyPrompt" @change="saved = false" />
          Vary the card prompt
        </label>
        <p class="muted">Changes apply from the next session.</p>
        <BusyButton type="submit" class="btn-primary save" :busy="saving" busy-label="Saving…">Save</BusyButton>
        <p v-if="saved" role="status" class="saved">Saved</p>
        <p v-if="saveError" role="alert" class="error">{{ saveError }}</p>
      </form>
    </section>

    <section class="card">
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
        <button type="button" class="btn-ghost test" @click="testVoice">Test voice</button>
      </template>
    </section>

    <section class="card">
      <h2>About</h2>
      <p v-if="version" class="muted">version {{ version }}</p>
    </section>
  </main>
</template>

<style scoped>
section { padding: 16px; margin-bottom: 16px; }
h2 { margin: 0 0 12px; font-family: var(--serif); font-size: 20px; font-weight: 600; color: var(--ink); }
form { display: flex; flex-direction: column; gap: 12px; }
label { display: block; color: var(--ink-soft); }
select { display: block; width: 100%; margin-top: 4px; padding: 0 12px; }
p { margin: 0; }
.save { width: 100%; }
.test { margin-top: 12px; }
.saved { color: var(--stage-known-fg); }
.switch { display: flex; align-items: center; gap: 12px; min-height: 44px; color: var(--ink); }
.switch input { width: 22px; height: 22px; margin: 0; accent-color: var(--ink); }
</style>
