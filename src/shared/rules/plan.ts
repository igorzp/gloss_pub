import type { CardMode, LocalDate, Meaning, Settings } from '../types'
import { CHOOSE_OPTION_COUNT, MAX_REVIEWS_PER_DAY } from './constants'
import { promoteToLearning } from './progression'
import { shuffle } from './shuffle'
import { spreadSameWord } from './spread'

export type PlanItemKind = 'review' | 'learning' | 'intro'
export interface PlanItem {
  meaningId: number
  wordId: number
  kind: PlanItemKind
  mode: CardMode
}

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

// ascending, nulls first
function cmpNullFirst(a: string | null, b: string | null): number {
  if (a === b) return 0
  if (a === null) return -1
  if (b === null) return 1
  return cmpStr(a, b)
}

// descending, nulls last
function cmpNullLastDesc(a: string | null, b: string | null): number {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return cmpStr(b, a)
}

function cmpNewOrder(a: Meaning, b: Meaning): number {
  return (
    cmpNullLastDesc(a.progress.learnNextAt, b.progress.learnNextAt) ||
    cmpStr(a.createdAt, b.createdAt) ||
    a.id - b.id
  )
}

export function buildDailyPlan(
  meanings: Meaning[],
  settings: Settings,
  today: LocalDate,
  rng: () => number,
): { promote: number[]; items: PlanItem[] } {
  // 1. Promote
  const learningNow = meanings.filter((m) => m.progress.stage === 'learning')
  const room = Math.max(0, settings.queueSize - learningNow.length)
  const promoted = meanings
    .filter((m) => m.progress.stage === 'new')
    .sort(cmpNewOrder)
    .slice(0, room)
  const promote = promoted.map((m) => m.id)

  // 2. Reviews
  const reviews = meanings
    .filter(
      (m) =>
        (m.progress.stage === 'review' || m.progress.stage === 'known') &&
        m.progress.dueDate !== null &&
        m.progress.dueDate <= today,
    )
    .sort((a, b) => cmpStr(a.progress.dueDate!, b.progress.dueDate!) || a.id - b.id)
    .slice(0, MAX_REVIEWS_PER_DAY)

  // 3. Learning (promoted copies are learning L1 via promoteToLearning; inputs not mutated)
  const promotedAsLearning: Meaning[] = promoted.map((m) => ({
    ...m,
    progress: promoteToLearning(m.progress, today),
  }))
  const pool = [...learningNow, ...promotedAsLearning]
  // Promotion clears learnNextAt, so intros are ranked by the value before promotion.
  const learnNextAt = new Map(meanings.map((m) => [m.id, m.progress.learnNextAt]))
  const intros = pool
    .filter((m) => m.progress.firstStudiedDate === null)
    .sort(
      (a, b) =>
        cmpNullLastDesc(learnNextAt.get(a.id) ?? null, learnNextAt.get(b.id) ?? null) ||
        cmpNullFirst(a.progress.enteredLearningDate, b.progress.enteredLearningDate) ||
        a.id - b.id,
    )
  const rest = pool
    .filter((m) => m.progress.firstStudiedDate !== null)
    .sort(
      (a, b) =>
        cmpNullFirst(a.progress.lastAskedDate, b.progress.lastAskedDate) ||
        cmpNullFirst(a.progress.enteredLearningDate, b.progress.enteredLearningDate) ||
        a.id - b.id,
    )

  const chooseOk = new Set(meanings.map((m) => m.wordId)).size >= CHOOSE_OPTION_COUNT
  const fix = (mode: CardMode): CardMode => (mode === 'choose' && !chooseOk ? 'write' : mode)

  const learningItems: PlanItem[] = [
    ...intros.map((m): PlanItem => ({ meaningId: m.id, wordId: m.wordId, kind: 'intro', mode: fix('choose') })),
    ...rest.map(
      (m): PlanItem => ({
        meaningId: m.id,
        wordId: m.wordId,
        kind: 'learning',
        mode: fix(m.progress.level === 2 ? 'write' : 'choose'),
      }),
    ),
  ].slice(0, settings.dailyLearning)

  // 4. Order: reviews first, then learning (or all shuffled together), then spread same-word items apart
  const ordered: PlanItem[] = [
    ...reviews.map((m): PlanItem => ({ meaningId: m.id, wordId: m.wordId, kind: 'review', mode: 'write' })),
    ...learningItems,
  ]
  const items = spreadSameWord(settings.shuffleSession ? shuffle(ordered, rng) : ordered)
  return { promote, items }
}
