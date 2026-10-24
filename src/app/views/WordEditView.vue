<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BusyButton from '../components/ui/BusyButton.vue'
import Skeleton from '../components/ui/Skeleton.vue'
import MeaningFields from '../components/MeaningFields.vue'
import { ApiError } from '../api'
import { STALE_MESSAGE, isStaleError, loadWords, removeWord, upsertWord, wordsState } from '../store/words'
import { emptyMeaningForm, formFromWord, meaningInputFromForm, validateForm } from '../wordForm'
import type { WordForm } from '../wordForm'
import { addMeanings, createWord, deleteMeaning, renameWord, updateMeaning } from '../wordsApi'
import type { Word } from '../../shared/types'

const route = useRoute()
const router = useRouter()

const wordId = computed(() => (route.params.id ? Number(route.params.id) : null))
const isEdit = wordId.value !== null
const existing = computed(() => wordsState.words.find((w) => w.id === wordId.value) ?? null)

const form = reactive<WordForm>({ text: '', meanings: [emptyMeaningForm()] })
const original = ref<Word | null>(null)
const errors = ref<string[]>([])
const message = ref<string | null>(null)
const duplicate = ref<Word | null>(null)
const savingAction = ref<'save' | 'add' | null>(null)
const saving = computed(() => savingAction.value !== null)
const deletingId = ref<number | null>(null)
const deleting = computed(() => deletingId.value !== null)
const retrying = ref(false)

if (!isEdit) {
  const q = route.query.text
  const text = (Array.isArray(q) ? q[0] : q)?.trim()
  if (text) form.text = text
}

if (isEdit) {
  let stop: (() => void) | null = null
  let done = false
  stop = watch(
    () => [existing.value, wordsState.status] as const,
    ([w]) => {
      if (done || !w || wordsState.status !== 'ready') return
      done = true
      original.value = w
      const f = formFromWord(w)
      form.text = f.text
      form.meanings = f.meanings
      if (route.query.add === '1') form.meanings.push(emptyMeaningForm())
      stop?.()
    },
    { immediate: true },
  )
}

function messageFor(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Unexpected error'
  if (e.kind === 'network') return 'Network error'
  if (e.kind === 'unauthorized') return 'Not authorized'
  return `Server error (${e.status})`
}

// Shows an API failure inline; `base` overrides the generic message.
function report(e: unknown, base?: string, progressed = false) {
  const body = e instanceof ApiError ? (e.body as { error?: string; issues?: string[] } | undefined) : undefined
  let text: string | null
  if (isStaleError(e)) {
    text = STALE_MESSAGE
    void loadWords().catch(() => {})
  } else if (e instanceof ApiError && e.status === 400 && body?.error === 'validation' && Array.isArray(body.issues)) {
    errors.value = body.issues
    text = null
  } else {
    text = base ?? messageFor(e)
  }
  if (progressed) {
    const tail = 'Some changes were saved; tap Save to retry the rest.'
    text = text === null ? tail : `${text}${text.endsWith('.') ? '' : '.'} ${tail}`
  }
  message.value = text
}

function isConflict(e: unknown): boolean {
  return e instanceof ApiError && e.kind === 'http' && e.status === 409
}

/** After adding, return to the top of the list so the Add button is in reach for the next word. */
async function finish(word: Word) {
  upsertWord(word)
  await router.push('/words')
}

async function save() {
  message.value = null
  duplicate.value = null
  if (saving.value || deleting.value) return
  errors.value = validateForm(form)
  if (errors.value.length > 0) return
  savingAction.value = 'save'
  try {
    if (!isEdit) await saveNew()
    else await saveEdit()
  } finally {
    savingAction.value = null
  }
}

async function saveNew() {
  try {
    const r = await createWord({ text: form.text.trim(), meanings: form.meanings.map(meaningInputFromForm) })
    await finish(r.word)
  } catch (e) {
    const body = e instanceof ApiError ? (e.body as { error?: string; word?: Word } | undefined) : undefined
    if (isConflict(e) && body?.error === 'duplicate_word' && body.word) duplicate.value = body.word
    else report(e)
  }
}

async function addToExisting() {
  const dup = duplicate.value
  if (!dup || saving.value) return
  savingAction.value = 'add'
  message.value = null
  try {
    const r = await addMeanings(dup.id, form.meanings.map(meaningInputFromForm))
    await finish(r.word)
  } catch (e) {
    report(e)
  } finally {
    savingAction.value = null
  }
}

function savedInput(m: Word['meanings'][number]) {
  return meaningInputFromForm(formFromWord({ ...(original.value as Word), meanings: [m] }).meanings[0])
}

async function saveEdit() {
  const id = wordId.value as number
  const text = form.text.trim()
  let progressed = false
  const accept = (w: Word) => {
    original.value = w
    upsertWord(w)
    progressed = true
  }
  try {
    if (original.value && text !== original.value.text) accept((await renameWord(id, text)).word)
    for (const m of form.meanings) {
      if (m.id === null) continue
      const saved = original.value?.meanings.find((x) => x.id === m.id)
      const input = meaningInputFromForm(m)
      if (saved && JSON.stringify(input) === JSON.stringify(savedInput(saved))) continue
      accept((await updateMeaning(m.id, input)).word)
    }
    const fresh = form.meanings.filter((m) => m.id === null)
    if (fresh.length > 0) accept((await addMeanings(id, fresh.map(meaningInputFromForm))).word)
    await router.push(`/words?open=${id}`)
  } catch (e) {
    const dup = isConflict(e) && ((e as ApiError).body as { error?: string } | undefined)?.error === 'duplicate_word'
    report(e, dup ? `"${text}" already exists.` : undefined, progressed)
  }
}

function discardBlock(i: number) {
  form.meanings.splice(i, 1)
}

async function onDeleteMeaning(id: number) {
  if (deleting.value || saving.value) return
  message.value = null
  const saved = form.meanings.filter((m) => m.id !== null)
  if (saved.length === 1) {
    if (form.meanings.length > 1) {
      message.value = 'Save the new meaning first, then delete this one.'
      return
    }
    const name = original.value?.text ?? form.text
    if (!confirm(`This is the only meaning — delete "${name}" and all its history?`)) return
  } else if (!confirm('Delete this meaning and its history?')) return
  deletingId.value = id
  try {
    const r = await deleteMeaning(id)
    if (r.word) {
      upsertWord(r.word)
      form.meanings = form.meanings.filter((m) => m.id !== id)
    } else {
      removeWord(wordId.value as number)
      await router.push('/words')
    }
  } catch (e) {
    report(e)
  } finally {
    deletingId.value = null
  }
}

async function retryLoad() {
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
    <div v-if="isEdit && wordsState.status === 'error' && !original">
      <p class="error">Could not load words.</p>
      <BusyButton :busy="retrying" busy-label="Retrying…" @click="retryLoad">Retry</BusyButton>
    </div>
    <Skeleton v-else-if="isEdit && wordsState.status !== 'ready'" />
    <p v-else-if="isEdit && !original && !existing">Word not found</p>
    <form v-else novalidate @submit.prevent="save">
      <h1 class="screen-title">{{ isEdit ? 'Edit word' : 'New word' }}</h1>
      <label class="field">
        Word
        <input
          v-model="form.text"
          type="text"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          data-testid="word-input"
        />
      </label>
      <MeaningFields
        v-for="(m, i) in form.meanings"
        :key="m.id ?? `new-${i}`"
        :meaning="m"
        :index="i"
        :disabled="saving || deleting"
        :deleting="deletingId === m.id"
        :can-discard="isEdit || form.meanings.length > 1"
        @remove="onDeleteMeaning(m.id as number)"
        @discard="discardBlock(i)"
      />
      <button type="button" class="btn-ghost" @click="form.meanings.push(emptyMeaningForm())">+ Add another meaning</button>
      <ul v-if="errors.length" class="error">
        <li v-for="e in errors" :key="e">{{ e }}</li>
      </ul>
      <p v-if="message" class="error" role="alert">{{ message }}</p>
      <div v-if="duplicate" class="dup">
        <p>"{{ duplicate.text }}" is already in your list.</p>
        <BusyButton :busy="savingAction === 'add'" :disabled="saving" busy-label="Saving…" @click="addToExisting">
          Add as new meaning(s) of "{{ duplicate.text }}"
        </BusyButton>
      </div>
      <div class="actions">
        <BusyButton type="submit" class="btn-primary" :busy="savingAction === 'save'" :disabled="saving || deleting" busy-label="Saving…">Save</BusyButton>
        <button type="button" class="btn-ghost" @click="router.push('/words')">Cancel</button>
      </div>
    </form>
  </main>
</template>

<style scoped>
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-weight: 600;
  color: var(--ink);
  margin-bottom: 16px;
}
.error {
  margin: 12px 0;
}
.actions {
  display: flex;
  gap: 8px;
  margin-top: 16px;
}
.dup {
  margin: 12px 0;
}
</style>
