import type { Word } from '../shared/types'

const norm = (s: string) => s.trim().normalize('NFC').toLowerCase()

export function searchWords(words: Word[], query: string): Word[] {
  const q = norm(query)
  if (q === '') return words
  return words.filter(
    (w) => norm(w.text).includes(q) || w.meanings.some((m) => norm(m.description).includes(q)),
  )
}
