import { canChoose } from '../../shared/rules/choose'
import type { TodayItem } from '../../shared/api'
import type { Word } from '../../shared/types'

export type Step = 'flashcard' | 'choose' | 'write'
export interface SessionCard { key: string; meaningId: number; wordId: number; step: Step; graded: boolean; practice: boolean; previousPromptKind?: TodayItem['previousPromptKind'] }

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
    cards.push({ ...base, key: `${it.position}:${step}`, step, graded: true, previousPromptKind: it.previousPromptKind })
  }
  return cards
}

/**
 * Re-queues a wrong graded card once as practice: at the end, unless the end is right after a card of the
 * same word; then the latest position at least two after the card whose neighbours are other words;
 * failing that, the end anyway.
 */
export function requeueWrong(queue: SessionCard[], card: SessionCard): SessionCard[] {
  if (!card.graded) return queue
  const practice: SessionCard = { ...card, previousPromptKind: undefined, key: card.key + ':practice', graded: false, practice: true }
  const from = queue.findIndex((c) => c.key === card.key) + 2
  const fits = (i: number) => queue[i - 1]?.wordId !== card.wordId && queue[i]?.wordId !== card.wordId
  let at = queue.length
  for (let i = queue.length; i >= from; i--) {
    if (fits(i)) {
      at = i
      break
    }
  }
  return [...queue.slice(0, at), practice, ...queue.slice(at)]
}

export function meaningNote(word: Word, meaningId: number): string | null {
  if (word.meanings.length < 2) return null
  const i = word.meanings.findIndex((m) => m.id === meaningId)
  if (i < 0) return null
  return `${word.text}: ${i + 1} of ${word.meanings.length} meanings`
}
