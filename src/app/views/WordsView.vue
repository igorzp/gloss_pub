<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import MeaningSummary from '../components/MeaningSummary.vue'
import { ApiError } from '../api'
import { searchWords } from '../search'
import { STALE_MESSAGE, isStaleError, loadWords, removeWord, upsertWord, wordsState } from '../store/words'
import type { Word } from '../../shared/types'
import { deleteMeaning, deleteWord, learnNext } from '../wordsApi'

const route = useRoute()
const query = ref('')
const open = ref<number | null>(route.query.open ? Number(route.query.open) : null)
const error = ref<string | null>(null)
const items = ref<HTMLElement[]>([])

const visible = computed(() => searchWords(wordsState.words, query.value))

onMounted(async () => {
  if (open.value === null) return
  await nextTick()
  const el = items.value.find((li) => li?.dataset.wordId === String(open.value))
  el?.scrollIntoView?.({ block: 'start' })
})

function toggle(id: number) {
  open.value = open.value === id ? null : id
}

function messageFor(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Unexpected error'
  if (e.kind === 'network') return 'Network error'
  if (e.kind === 'unauthorized') return 'Not authorized'
  return `Server error (${e.status})`
}

async function run(action: () => Promise<void>) {
  error.value = null
  try {
    await action()
  } catch (e) {
    if (isStaleError(e)) {
      error.value = STALE_MESSAGE
      void loadWords().catch(() => {})
    } else {
      error.value = messageFor(e)
    }
  }
}

const onDeleteWord = (id: number, text: string) =>
  run(async () => {
    if (!confirm(`Delete "${text}" and all its history?`)) return
    const r = await deleteWord(id)
    removeWord(r.deletedWordId)
  })

const onDeleteMeaning = (w: Word, id: number) =>
  run(async () => {
    const text =
      w.meanings.length === 1
        ? `This is the only meaning — delete "${w.text}" and all its history?`
        : 'Delete this meaning and its history?'
    if (!confirm(text)) return
    const r = await deleteMeaning(id)
    if (r.word) upsertWord(r.word)
    else if (r.deletedWordId !== null) removeWord(r.deletedWordId)
  })

const onLearnNext = (id: number) =>
  run(async () => {
    const r = await learnNext(id)
    upsertWord(r.word)
  })

function retry() {
  void loadWords().catch(() => {})
}
</script>

<template>
  <main class="page">
    <div class="top">
      <input
        v-model="query"
        type="search"
        placeholder="Search words"
        aria-label="Search words"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
      />
      <RouterLink to="/words/new" class="btn">Add word</RouterLink>
    </div>
    <p v-if="error" role="alert" class="error">{{ error }}</p>

    <p v-if="wordsState.status === 'loading' || wordsState.status === 'idle'">Loading…</p>
    <div v-else-if="wordsState.status === 'error'">
      <p class="error">Could not load words.</p>
      <button type="button" @click="retry">Retry</button>
    </div>
    <p v-else-if="wordsState.words.length === 0">
      No words yet. <RouterLink to="/words/new">Add word</RouterLink>
    </p>
    <p v-else-if="visible.length === 0">No matches.</p>
    <ul v-else class="list">
      <li v-for="w in visible" :key="w.id" :data-word-id="w.id" ref="items">
        <button type="button" class="toggle" data-testid="word-toggle" :aria-expanded="open === w.id" @click="toggle(w.id)">
          {{ w.text }}
        </button>
        <div v-if="open === w.id" class="details">
          <MeaningSummary
            v-for="m in w.meanings"
            :key="m.id"
            :meaning="m"
            @delete="onDeleteMeaning(w, m.id)"
            @learn-next="onLearnNext(m.id)"
          />
          <div class="actions">
            <RouterLink :to="`/words/${w.id}/edit`" class="btn">Edit</RouterLink>
            <RouterLink :to="`/words/${w.id}/edit?add=1`" class="btn">Add meaning</RouterLink>
            <button type="button" data-scope="word" class="danger" @click="onDeleteWord(w.id, w.text)">Delete</button>
          </div>
        </div>
      </li>
    </ul>
  </main>
</template>

<style scoped>
.page {
  max-width: 640px;
  margin: 0 auto;
  padding: 16px;
}
.top {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}
.top input {
  flex: 1;
  min-width: 0;
}
.list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.list li {
  border-bottom: 1px solid #e5e5ea;
}
.toggle {
  width: 100%;
  text-align: left;
  border: 0;
  background: none;
  font-size: 18px;
  font-weight: 600;
}
.details {
  padding: 0 0 12px 8px;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}
.error {
  color: #b00020;
}
</style>
