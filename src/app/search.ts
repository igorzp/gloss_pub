import type { Word } from '../shared/types'

const norm = (s: string) => s.trim().normalize('NFC').toLowerCase()

export function searchWords(words: Word[], query: string): Word[] {
  const q = norm(query)
  if (q === '') return words
  return words.filter(
    (w) => norm(w.text).includes(q) || w.meanings.some((m) => norm(m.description).includes(q)),
  )
}

/** True when the trimmed query is not empty and no word's text equals it, so "+ Add" makes sense. */
export function showAddCard(words: Word[], query: string): boolean {
  const q = norm(query)
  return q !== '' && !words.some((w) => norm(w.text) === q)
}
