import { reactive } from 'vue'
import { ApiError } from '../api'
import { wordsApi } from '../wordsApi'
import type { Meaning, Settings, Word } from '../../shared/types'

export const wordsState = reactive<{
  words: Word[]
  settings: Settings | null
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: ApiError | null
}>({ words: [], settings: null, status: 'idle', error: null })

export function sortWords(words: Word[]): Word[] {
  return [...words].sort((a, b) => a.text.localeCompare(b.text, 'en', { sensitivity: 'base' }))
}

let loadSeq = 0
let mutationSeq = 0

export async function loadWords(api: Pick<typeof wordsApi, 'getBootstrap'> = wordsApi): Promise<void> {
  const seq = ++loadSeq
  const mutations = mutationSeq
  const prev = wordsState.status
  if (prev !== 'ready') wordsState.status = 'loading'
  const superseded = () => seq !== loadSeq
  const mutated = () => mutations !== mutationSeq
  try {
    const r = await api.getBootstrap()
    if (superseded()) return
    if (mutated()) return loadWords(api)
    wordsState.words = sortWords(r.words)
    wordsState.settings = r.settings
    wordsState.error = null
    wordsState.status = 'ready'
  } catch (e) {
    if (!(e instanceof ApiError)) {
      if (!superseded()) wordsState.status = wordsState.settings ? 'ready' : 'idle'
      throw e
    }
    if (superseded()) return
    if (mutated()) return loadWords(api)
    wordsState.error = e
    wordsState.status = prev === 'ready' ? 'ready' : 'error'
  }
}

/** Replace the cached settings. Bumps mutationSeq so an in-flight bootstrap can't overwrite them. */
export function setSettings(s: Settings): void {
  mutationSeq++
  wordsState.settings = s
}

export function upsertWord(word: Word): void {
  mutationSeq++
  const rest = wordsState.words.filter((w) => w.id !== word.id)
  wordsState.words = sortWords([...rest, word])
}

/** Patch one meaning in place. Deliberately does not bump mutationSeq: answers are frequent and must not force refetch loops. */
export function upsertMeaning(m: Meaning): void {
  const w = wordsState.words.find((x) => x.id === m.wordId)
  if (!w) return
  wordsState.words = sortWords(
    wordsState.words.map((x) => (x === w ? { ...x, meanings: x.meanings.map((y) => (y.id === m.id ? m : y)) } : x)),
  )
}

export function removeWord(id: number): void {
  mutationSeq++
  wordsState.words = wordsState.words.filter((w) => w.id !== id)
}

export function startVisibilityRefresh(doc: Document = document, load: () => Promise<void> = loadWords): () => void {
  const onChange = () => {
    if (doc.visibilityState === 'visible') void load()
  }
  doc.addEventListener('visibilitychange', onChange)
  return () => doc.removeEventListener('visibilitychange', onChange)
}

export const STALE_MESSAGE = 'This word changed on another device — refreshed.'

/** 404/409 (other than a duplicate word) mean our copy of the word list is stale. */
export function isStaleError(e: unknown): boolean {
  if (!(e instanceof ApiError) || e.kind !== 'http') return false
  if (e.status === 404) return true
  return e.status === 409 && (e.body as { error?: string } | undefined)?.error !== 'duplicate_word'
}
