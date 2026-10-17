import { canChoose } from '../../shared/rules/choose'
import type { TodayItem } from '../../shared/api'
import type { Word } from '../../shared/types'

export type Step = 'flashcard' | 'choose' | 'write'
export interface SessionCard { key: string; meaningId: number; wordId: number; step: Step; graded: boolean; practice: boolean }

export function buildQueue(items: TodayItem[], words: Word[]): SessionCard[] {
  const known = new Set(words.flatMap((w) => w.meanings.map((m) => m.id)))
  const choosable = canChoose(words)
  const cards: SessionCard[] = []
  const sorted = [...items].sort((a, b) => a.position - b.position)
  for (const it of sorted) {
    if (it.answered || !known.has(it.meaningId)) continue
    const base = { meaningId: it.meaningId, wordId: it.wordId, practice: false }
    const step: Step = it.mode === 'choose' && choosable ? 'choose' : 'write'
    if (it.kind === 'intro') {
      cards.push({ ...base, key: `${it.position}:flashcard`, step: 'flashcard', graded: false })
    }
    cards.push({ ...base, key: `${it.position}:${step}`, step, graded: true })
  }
  return cards
}

export function requeueWrong(queue: SessionCard[], card: SessionCard): SessionCard[] {
  if (!card.graded) return queue
  return [...queue, { ...card, key: card.key + ':practice', graded: false, practice: true }]
}

export function meaningNote(word: Word, meaningId: number): string | null {
  if (word.meanings.length < 2) return null
  const i = word.meanings.findIndex((m) => m.id === meaningId)
  if (i < 0) return null
  return `${word.text}: ${i + 1} of ${word.meanings.length} meanings`
}
