import type { CardMode, LocalDate, Meaning, Settings } from '../types'
import { MAX_REVIEWS_PER_DAY } from './constants'

export type PlanItemKind = 'review' | 'learning' | 'intro'
export interface PlanItem {
  meaningId: number
  wordId: number
  kind: PlanItemKind
  mode: CardMode
}

const MIN_WORDS_FOR_CHOOSE = 4 // same threshold as canChoose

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

function cmpNewOrder(a: Meaning, b: Meaning): number {
  const an = a.progress.learnNextAt
  const bn = b.progress.learnNextAt
  if (an !== bn) {
    if (an === null) return 1
    if (bn === null) return -1
    return cmpStr(bn, an) // descending
  }
  return cmpStr(a.createdAt, b.createdAt) || a.id - b.id
}

export function buildDailyPlan(
  meanings: Meaning[],
  settings: Settings,
  today: LocalDate,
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

  // 3. Learning (promoted treated as learning L1, never studied; inputs not mutated)
  const promotedAsLearning: Meaning[] = promoted.map((m) => ({
    ...m,
    progress: {
      ...m.progress,
      stage: 'learning',
      level: 1,
      enteredLearningDate: today,
      firstStudiedDate: null,
    },
  }))
  const pool = [...learningNow, ...promotedAsLearning]
  const intros = pool
    .filter((m) => m.progress.firstStudiedDate === null)
    .sort(
      (a, b) =>
        cmpNullFirst(a.progress.enteredLearningDate, b.progress.enteredLearningDate) || a.id - b.id,
    )
  const rest = pool
    .filter((m) => m.progress.firstStudiedDate !== null)
    .sort(
      (a, b) =>
        cmpNullFirst(a.progress.lastAskedDate, b.progress.lastAskedDate) ||
        cmpNullFirst(a.progress.enteredLearningDate, b.progress.enteredLearningDate) ||
        a.id - b.id,
    )

  const chooseOk = new Set(meanings.map((m) => m.wordId)).size >= MIN_WORDS_FOR_CHOOSE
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

  // 4. Order + adjacency pass
  const items: PlanItem[] = [
    ...reviews.map((m): PlanItem => ({ meaningId: m.id, wordId: m.wordId, kind: 'review', mode: 'write' })),
    ...learningItems,
  ]
  for (let i = 1; i < items.length; i++) {
    if (items[i].wordId !== items[i - 1].wordId) continue
    for (let j = i + 1; j < items.length; j++) {
      if (items[j].wordId !== items[i - 1].wordId) {
        ;[items[i], items[j]] = [items[j], items[i]]
        break
      }
    }
  }
  return { promote, items }
}
