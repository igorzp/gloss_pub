<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import MeaningSummary from '../components/MeaningSummary.vue'
import BusyButton from '../components/ui/BusyButton.vue'
import Skeleton from '../components/ui/Skeleton.vue'
import { ApiError, localDate } from '../api'
import { wordChips } from '../format'
import { searchWords, showAddCard } from '../search'
import { splitDescription } from '../../shared/rules/hints'
import { STALE_MESSAGE, isStaleError, loadWords, removeWord, upsertWord, wordsState } from '../store/words'
import type { Word } from '../../shared/types'
import { deleteMeaning, deleteWord, learnNext } from '../wordsApi'

const route = useRoute()
const query = ref('')
const open = ref<number | null>(route.query.open ? Number(route.query.open) : null)
const error = ref<string | null>(null)
const items = ref<HTMLElement[]>([])

const visible = computed(() => searchWords(wordsState.words, query.value))
const trimmedQuery = computed(() => query.value.trim())
const addCard = computed(() => showAddCard(wordsState.words, query.value))
const today = localDate()

type Busy = { kind: 'delete-word' | 'delete' | 'learn-next'; id: number }
/** The action whose request is running; its button shows the busy label and ignores taps. */
const busy = ref<Busy | null>(null)
const isBusy = (kind: Busy['kind'], id: number) => busy.value?.kind === kind && busy.value.id === id
/** Which of a meaning's buttons is busy, for MeaningSummary. */
const meaningBusy = (id: number) => (isBusy('delete', id) ? 'delete' : isBusy('learn-next', id) ? 'learn-next' : null)
const retrying = ref(false)

const firstDescription = (w: Word) => splitDescription(w.meanings[0]?.description ?? '')
const countLabel = (w: Word) =>
  w.meanings.length === 1 ? w.meanings[0].partOfSpeech || '1 meaning' : `${w.meanings.length} meanings`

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

async function run(kind: Busy['kind'], id: number, action: () => Promise<void>) {
  if (busy.value) return
  error.value = null
  busy.value = { kind, id }
  try {
    await action()
  } catch (e) {
    if (isStaleError(e)) {
      error.value = STALE_MESSAGE
      void loadWords().catch(() => {})
    } else {
      error.value = messageFor(e)
    }
  } finally {
    busy.value = null
  }
}

const onDeleteWord = (id: number, text: string) =>
  run('delete-word', id, async () => {
    if (!confirm(`Delete "${text}" and all its history?`)) return
    const r = await deleteWord(id)
    removeWord(r.deletedWordId)
  })

const onDeleteMeaning = (w: Word, id: number) =>
  run('delete', id, async () => {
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
  run('learn-next', id, async () => {
    const r = await learnNext(id)
    upsertWord(r.word)
  })

async function retry() {
  if (retrying.value) return
  retrying.value = true
  try {
    await loadWords().catch(() => {})
  } finally {
    retrying.value = false
  }
}
</script>

<template>
  <main class="page">
    <h1 class="screen-title">Words</h1>
    <input
      v-model="query"
      class="search"
      type="search"
      placeholder="Search words"
      aria-label="Search words"
      autocapitalize="off"
      autocorrect="off"
      spellcheck="false"
    />
    <p v-if="error" role="alert" class="error">{{ error }}</p>

    <Skeleton v-if="wordsState.status === 'loading' || wordsState.status === 'idle'" :lines="4" />
    <div v-else-if="wordsState.status === 'error'">
      <p class="error">Could not load words.</p>
      <BusyButton :busy="retrying" busy-label="Retrying…" @click="retry">Retry</BusyButton>
    </div>
    <template v-else>
      <RouterLink
        v-if="addCard"
        class="add-card"
        :to="{ path: '/words/new', query: { text: trimmedQuery } }"
      >
        <span class="add-title">+ Add “{{ trimmedQuery }}”</span>
        <span class="add-sub">Not in your list yet</span>
      </RouterLink>
      <RouterLink v-else-if="trimmedQuery === ''" class="add-card" to="/words/new">
        <span class="add-title">+ New word</span>
      </RouterLink>
      <p v-if="wordsState.words.length === 0" class="muted">No words yet.</p>
      <p v-else-if="visible.length === 0" class="muted">No matches.</p>
      <ul v-else class="list">
        <li v-for="w in visible" :key="w.id" :data-word-id="w.id" ref="items" class="card">
          <button type="button" class="toggle" data-testid="word-toggle" :aria-expanded="open === w.id" @click="toggle(w.id)">
            <span class="head">
              <span class="word serif">{{ w.text }}</span>
              <span class="count muted">{{ countLabel(w) }}</span>
            </span>
            <span class="desc serif">
              <template v-for="(s, i) in firstDescription(w)" :key="i">
                <span v-if="s.kind === 'hint'" class="hint">{{ s.text }}</span>
                <template v-else>{{ s.text }}</template>
              </template>
            </span>
            <span class="chips">
              <span v-for="c in wordChips(w.meanings.map((m) => m.progress), today)" :key="c.label" class="chip" :class="`tone-${c.tone}`">{{ c.label }}<template v-if="c.count > 1"> ×{{ c.count }}</template></span>
            </span>
          </button>
          <div v-if="open === w.id" class="details">
            <MeaningSummary
              v-for="m in w.meanings"
              :key="m.id"
              :meaning="m"
              :busy="meaningBusy(m.id)"
              @delete="onDeleteMeaning(w, m.id)"
              @learn-next="onLearnNext(m.id)"
            />
            <div class="actions">
              <RouterLink :to="`/words/${w.id}/edit`" class="btn btn-ghost">Edit</RouterLink>
              <RouterLink :to="`/words/${w.id}/edit?add=1`" class="btn btn-ghost">Add meaning</RouterLink>
              <BusyButton
                data-scope="word"
                class="btn-danger"
                :busy="isBusy('delete-word', w.id)"
                :disabled="busy !== null"
                busy-label="Deleting…"
                @click="onDeleteWord(w.id, w.text)"
              >Delete</BusyButton>
            </div>
          </div>
        </li>
      </ul>
    </template>
  </main>
</template>

<style scoped>
.search {
  width: 100%;
  margin-bottom: 12px;
}
.add-card {
  display: block;
  box-sizing: border-box;
  margin-bottom: 12px;
  padding: 12px 14px;
  border: 1.5px dashed var(--accent);
  border-radius: var(--radius-card);
  color: var(--accent-text);
  font-weight: 600;
  text-decoration: none;
  overflow-wrap: anywhere;
}
.add-title,
.add-sub {
  display: block;
}
.add-sub {
  margin-top: 2px;
  font-weight: 400;
  color: var(--muted);
}
.list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.toggle {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
  width: 100%;
  min-height: 44px;
  padding: 12px 14px;
  border: 0;
  background: none;
  text-align: left;
  color: var(--ink);
}
.head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
}
.word {
  font-size: 18px;
  font-weight: 600;
}
.count {
  flex: none;
  font-size: 14px;
}
.desc {
  color: var(--ink-soft);
}
.hint {
  color: var(--muted);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 2px;
}
.chip {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
}
.tone-new { background: var(--stage-new-bg); color: var(--stage-new-fg); }
.tone-learning { background: var(--stage-learning-bg); color: var(--stage-learning-fg); }
.tone-review { background: var(--stage-review-bg); color: var(--stage-review-fg); }
.tone-known { background: var(--stage-known-bg); color: var(--stage-known-fg); }
.details {
  padding: 0 14px 12px;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}
</style>
