import { canChoose } from '../../shared/rules/choose'
import { PRACTICE_SIZE } from '../../shared/rules/constants'
import { spreadSameWord } from '../../shared/rules/spread'
import type { Meaning, Word } from '../../shared/types'
import type { SessionCard, Step } from '../session/queue'

export type PracticeScope = 'all' | 'learning' | 'review' | 'known' | 'most-missed' | 'recent'
export type PracticeMode = 'flashcard' | 'choose' | 'write'

const cmpStr = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** The meanings a scope covers; most-missed and recent are ranked and capped at PRACTICE_SIZE. */
export function practiceMeanings(words: Word[], scope: PracticeScope): Meaning[] {
  const all = words.flatMap((w) => w.meanings)
  switch (scope) {
    case 'all':
      return all
    case 'learning':
    case 'review':
    case 'known':
      return all.filter((m) => m.progress.stage === scope)
    case 'most-missed':
      return all
        .filter((m) => m.progress.wrongCount > 0)
        .sort(
          (a, b) =>
            b.progress.wrongCount - a.progress.wrongCount ||
            a.progress.correctCount - b.progress.correctCount ||
            a.id - b.id,
        )
        .slice(0, PRACTICE_SIZE)
    case 'recent':
      return [...all].sort((a, b) => cmpStr(b.createdAt, a.createdAt) || b.id - a.id).slice(0, PRACTICE_SIZE)
  }
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function buildPracticeQueue(
  words: Word[],
  scope: PracticeScope,
  mode: PracticeMode,
  rng: () => number,
): SessionCard[] {
  const picked = shuffle(practiceMeanings(words, scope), rng).slice(0, PRACTICE_SIZE)
  const step: Step = mode === 'choose' && !canChoose(words) ? 'write' : mode
  return spreadSameWord(
    picked.map(
      (m): SessionCard => ({ key: `${m.id}:${step}`, meaningId: m.id, wordId: m.wordId, step, graded: false, practice: true }),
    ),
  )
}
