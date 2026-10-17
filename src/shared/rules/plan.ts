import type { CardMode, LocalDate, Meaning, Settings } from '../types'
import { CHOOSE_OPTION_COUNT, MAX_REVIEWS_PER_DAY } from './constants'
import { promoteToLearning } from './progression'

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

/**
 * Order-preserving greedy: repeatedly take the earliest remaining item whose word differs from the
 * previous one and that leaves the remainder arrangeable. Never leaves two same-word items adjacent
 * when some valid order exists; otherwise degrades to the earliest non-conflicting (then earliest) item.
 */
function spreadSameWord(input: PlanItem[]): PlanItem[] {
  const remaining = input.slice()
  const cnt = new Map<number, number>()
  for (const it of remaining) cnt.set(it.wordId, (cnt.get(it.wordId) ?? 0) + 1)

  const arrangeableAfter = (x: PlanItem): boolean => {
    const r = remaining.length - 1
    const ceil = Math.ceil(r / 2)
    for (const [w, c] of cnt) {
      const after = w === x.wordId ? c - 1 : c
      if (after > ceil) return false
      if (w === x.wordId && after > Math.floor(r / 2)) return false
    }
    return true
  }

  const out: PlanItem[] = []
  let prev: number | null = null
  while (remaining.length > 0) {
    let idx = remaining.findIndex((x) => x.wordId !== prev && arrangeableAfter(x))
    if (idx === -1) idx = remaining.findIndex((x) => x.wordId !== prev)
    if (idx === -1) idx = 0
    const [x] = remaining.splice(idx, 1)
    cnt.set(x.wordId, cnt.get(x.wordId)! - 1)
    out.push(x)
    prev = x.wordId
  }
  return out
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

  // 4. Order: reviews first, then learning, then spread same-word items apart
  const items = spreadSameWord([
    ...reviews.map((m): PlanItem => ({ meaningId: m.id, wordId: m.wordId, kind: 'review', mode: 'write' })),
    ...learningItems,
  ])
  return { promote, items }
}
