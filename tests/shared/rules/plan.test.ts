import { describe, expect, it } from 'vitest'
import { buildDailyPlan } from '../../../src/shared/rules/plan'
import type { PlanItem } from '../../../src/shared/rules/plan'
import type { Meaning, Settings } from '../../../src/shared/types'
import { meaning } from '../factories'

const today = '2026-10-17'
const settings: Settings = { dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: false }

function learning(id: number, extra: Record<string, unknown> = {}) {
  return meaning({
    id,
    progress: {
      stage: 'learning',
      level: 1,
      enteredLearningDate: '2026-10-01',
      firstStudiedDate: '2026-10-02',
      lastAskedDate: '2026-10-16',
      ...extra,
    },
  })
}

function due(id: number, dueDate: string, extra: Record<string, unknown> = {}) {
  return meaning({ id, progress: { stage: 'review', level: null, reviewStep: 0, dueDate, ...extra } })
}

function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

function noAdjacent(items: PlanItem[]) {
  for (let i = 1; i < items.length; i++) expect(items[i].wordId).not.toBe(items[i - 1].wordId)
}

describe('buildDailyPlan', () => {
  it('empty input', () => {
    expect(buildDailyPlan([], settings, today, lcg(1))).toEqual({ promote: [], items: [] })
  })

  it('promotes up to queue size', () => {
    const ms = [
      ...Array.from({ length: 12 }, (_, i) => learning(i + 1)),
      meaning({ id: 101, createdAt: '2026-10-05T00:00:00Z' }),
      meaning({ id: 102, createdAt: '2026-10-01T00:00:00Z' }),
      meaning({ id: 103, createdAt: '2026-10-03T00:00:00Z' }),
      meaning({ id: 104, createdAt: '2026-10-04T00:00:00Z' }),
      meaning({ id: 105, createdAt: '2026-10-02T00:00:00Z' }),
    ]
    expect(buildDailyPlan(ms, settings, today, lcg(1)).promote).toEqual([102, 105, 103])
  })

  it('learn next goes first', () => {
    const ms = [
      meaning({ id: 1, createdAt: '2026-10-01T00:00:00Z' }),
      meaning({ id: 2, createdAt: '2026-10-02T00:00:00Z', progress: { learnNextAt: '2026-10-10T00:00:00Z' } }),
      meaning({ id: 3, createdAt: '2026-10-03T00:00:00Z' }),
      meaning({ id: 4, createdAt: '2026-10-04T00:00:00Z', progress: { learnNextAt: '2026-10-12T00:00:00Z' } }),
      meaning({ id: 5, createdAt: '2026-10-05T00:00:00Z' }),
    ]
    const s = { dailyLearning: 10, queueSize: 2, shuffleSession: false, varyPrompt: false }
    expect(buildDailyPlan(ms, s, today, lcg(1)).promote).toEqual([4, 2])
    expect(buildDailyPlan(ms, { ...s, queueSize: 1, shuffleSession: false, varyPrompt: false }, today, lcg(1)).promote).toEqual([4])
  })

  it('review cap', () => {
    const ms = [
      ...Array.from({ length: 35 }, (_, i) =>
        due(i + 1, `2026-09-${String(i < 30 ? 1 + (i % 28) : 1).padStart(2, '0')}`),
      ),
      due(200, '2026-10-18'),
    ]
    const items = buildDailyPlan(ms, settings, today, lcg(1)).items
    expect(items).toHaveLength(30)
    expect(items.every((i) => i.kind === 'review')).toBe(true)
    expect(items.some((i) => i.meaningId === 200)).toBe(false)
    const sorted = [...ms]
      .filter((m) => m.id !== 200)
      .sort((a, b) => a.progress.dueDate!.localeCompare(b.progress.dueDate!) || a.id - b.id)
      .slice(0, 30)
      .map((m) => m.id)
    expect(items.map((i) => i.meaningId).sort((a, b) => a - b)).toEqual(sorted.sort((a, b) => a - b))
  })

  it("reviews before learning, all review mode 'write'", () => {
    const ms = [learning(1), due(2, '2026-10-10'), due(3, '2026-10-17', { stage: 'known' })]
    const items = buildDailyPlan(ms, settings, today, lcg(1)).items
    expect(items.map((i) => i.kind)).toEqual(['review', 'review', 'learning'])
    expect(items.filter((i) => i.kind === 'review').every((i) => i.mode === 'write')).toBe(true)
  })

  it('intro always included', () => {
    const ms = [
      ...Array.from({ length: 15 }, (_, i) => learning(i + 1)),
      meaning({ id: 101, createdAt: '2026-10-01T00:00:00Z' }),
      meaning({ id: 102, createdAt: '2026-10-02T00:00:00Z' }),
      meaning({ id: 103, createdAt: '2026-10-03T00:00:00Z' }),
    ]
    const plan = buildDailyPlan(ms, { dailyLearning: 10, queueSize: 18, shuffleSession: false, varyPrompt: false }, today, lcg(1))
    expect(plan.promote).toEqual([101, 102, 103])
    const intros = plan.items.filter((i) => i.kind === 'intro')
    expect(intros.map((i) => i.meaningId).sort()).toEqual([101, 102, 103])
    expect(intros.every((i) => i.mode === 'choose')).toBe(true)
    expect(plan.items).toHaveLength(10)
  })

  it('intros: a Learn-next meaning gets a place when more are promoted than dailyLearning', () => {
    const ms = [
      learning(1, { enteredLearningDate: '2026-10-10', firstStudiedDate: null, lastAskedDate: null }),
      meaning({ id: 6, createdAt: '2026-10-01T00:00:00Z' }),
      meaning({ id: 9, createdAt: '2026-10-09T00:00:00Z', progress: { learnNextAt: '2026-10-16T00:00:00Z' } }),
    ]
    const plan = buildDailyPlan(ms, { dailyLearning: 2, queueSize: 10, shuffleSession: false, varyPrompt: false }, today, lcg(1))
    expect(plan.promote).toEqual([9, 6])
    expect(plan.items.map((i) => i.meaningId)).toEqual([9, 1])
    expect(plan.items.every((i) => i.kind === 'intro')).toBe(true)
  })

  it('intros: learnNextAt descending, then enteredLearningDate, then id', () => {
    const ms = [
      learning(1, { enteredLearningDate: '2026-10-10', firstStudiedDate: null, lastAskedDate: null }),
      learning(2, { enteredLearningDate: '2026-10-05', firstStudiedDate: null, lastAskedDate: null }),
      meaning({ id: 7, createdAt: '2026-10-01T00:00:00Z', progress: { learnNextAt: '2026-10-11T00:00:00Z' } }),
      meaning({ id: 8, createdAt: '2026-10-01T00:00:00Z', progress: { learnNextAt: '2026-10-12T00:00:00Z' } }),
      meaning({ id: 4, createdAt: '2026-10-01T00:00:00Z' }),
      meaning({ id: 3, createdAt: '2026-10-02T00:00:00Z' }),
    ]
    const plan = buildDailyPlan(ms, { dailyLearning: 10, queueSize: 10, shuffleSession: false, varyPrompt: false }, today, lcg(1))
    expect(plan.items.map((i) => i.meaningId)).toEqual([8, 7, 2, 1, 3, 4])
  })

  it('rotation', () => {
    const ms = Array.from({ length: 15 }, (_, i) =>
      learning(i + 1, { lastAskedDate: i < 10 ? '2026-10-16' : '2026-10-15' }),
    )
    const ids = buildDailyPlan(ms, settings, today, lcg(1)).items.map((i) => i.meaningId)
    expect(ids).toHaveLength(10)
    for (const id of [11, 12, 13, 14, 15]) expect(ids).toContain(id)
  })

  it('level picks mode', () => {
    const ms = [learning(1, { level: 1 }), learning(2, { level: 2 }), learning(3), learning(4)]
    const items = buildDailyPlan(ms, settings, today, lcg(1)).items
    expect(items.find((i) => i.meaningId === 1)!.mode).toBe('choose')
    expect(items.find((i) => i.meaningId === 2)!.mode).toBe('write')
  })

  it('fewer than 4 words → choose becomes write', () => {
    const ms = [learning(1), learning(2), learning(3, { level: 2 })]
    const items = buildDailyPlan(ms, settings, today, lcg(1)).items
    expect(items.every((i) => i.mode === 'write')).toBe(true)
  })

  it('no same-word adjacency', () => {
    const ms = [
      meaning({ id: 1, wordId: 10, progress: { stage: 'review', dueDate: '2026-10-01' } }),
      meaning({ id: 2, wordId: 10, progress: { stage: 'review', dueDate: '2026-10-02' } }),
      meaning({ id: 3, wordId: 11, progress: { stage: 'review', dueDate: '2026-10-03' } }),
    ]
    const items = buildDailyPlan(ms, settings, today, lcg(1)).items
    expect(items).toHaveLength(3)
    for (let i = 1; i < items.length; i++) expect(items[i].wordId).not.toBe(items[i - 1].wordId)
  })

  it('adjacency impossible', () => {
    const ms = [
      meaning({ id: 1, wordId: 10, progress: { stage: 'review', dueDate: '2026-10-01' } }),
      meaning({ id: 2, wordId: 10, progress: { stage: 'review', dueDate: '2026-10-02' } }),
    ]
    expect(buildDailyPlan(ms, settings, today, lcg(1)).items.map((i) => i.meaningId)).toEqual([1, 2])
  })

  it('promote is not reflected as mutation', () => {
    const ms = [meaning({ id: 1 }), meaning({ id: 2 })]
    const plan = buildDailyPlan(ms, settings, today, lcg(1))
    expect(plan.promote).toEqual([1, 2])
    expect(ms.every((m) => m.progress.stage === 'new')).toBe(true)
    expect(ms.every((m) => m.progress.enteredLearningDate === null)).toBe(true)
  })

  it('reviews ordered by dueDate then id, regardless of input order', () => {
    const ms = [
      learning(1),
      due(5, '2026-10-15'),
      due(4, '2026-10-10'),
      due(7, '2026-10-05'),
      due(6, '2026-10-05'),
    ]
    expect(buildDailyPlan(ms, settings, today, lcg(1)).items.map((i) => i.meaningId)).toEqual([6, 7, 4, 5, 1])
  })

  it('learning above queue size promotes nothing', () => {
    const ms = [
      ...Array.from({ length: 16 }, (_, i) => learning(i + 1)),
      meaning({ id: 101 }),
      meaning({ id: 102 }),
      meaning({ id: 103 }),
    ]
    expect(buildDailyPlan(ms, settings, today, lcg(1)).promote).toEqual([])
  })

  it('adjacency: tail case with two promoted meanings of the same word', () => {
    const ms = [
      meaning({ id: 1, wordId: 1 }),
      meaning({ id: 2, wordId: 2 }),
      meaning({ id: 3, wordId: 3 }),
      meaning({ id: 4, wordId: 4 }),
      meaning({ id: 5, wordId: 4 }),
    ]
    const plan = buildDailyPlan(ms, settings, today, lcg(1))
    expect(plan.promote).toEqual([1, 2, 3, 4, 5])
    expect(plan.items).toHaveLength(5)
    expect(plan.items.every((i) => i.kind === 'intro')).toBe(true)
    noAdjacent(plan.items)
  })

  it('adjacency: [A,A,A,B,B] -> A B A B A', () => {
    const ms = [
      meaning({ id: 1, wordId: 10, progress: { stage: 'review', reviewStep: 0, dueDate: '2026-10-01' } }),
      meaning({ id: 2, wordId: 10, progress: { stage: 'review', reviewStep: 0, dueDate: '2026-10-02' } }),
      meaning({ id: 3, wordId: 10, progress: { stage: 'review', reviewStep: 0, dueDate: '2026-10-03' } }),
      meaning({ id: 4, wordId: 11, progress: { stage: 'review', reviewStep: 0, dueDate: '2026-10-04' } }),
      meaning({ id: 5, wordId: 11, progress: { stage: 'review', reviewStep: 0, dueDate: '2026-10-05' } }),
    ]
    const items = buildDailyPlan(ms, settings, today, lcg(1)).items
    expect(items.map((i) => i.wordId)).toEqual([10, 11, 10, 11, 10])
    expect(items.map((i) => i.meaningId)).toEqual([1, 4, 2, 5, 3])
  })

  it('adjacency: only two learning meanings of one word keep their order', () => {
    const ms = [
      learning(1, { lastAskedDate: '2026-10-10' }),
      learning(2, { lastAskedDate: '2026-10-11' }),
    ].map((m) => ({ ...m, wordId: 10 }))
    expect(buildDailyPlan(ms, settings, today, lcg(1)).items.map((i) => i.meaningId)).toEqual([1, 2])
  })

  it('adjacency: original order unchanged when there is no conflict', () => {
    const ms = [
      learning(1, { lastAskedDate: '2026-10-10' }),
      learning(2, { lastAskedDate: '2026-10-11' }),
      due(3, '2026-10-05'),
      due(4, '2026-10-01'),
    ]
    const items = buildDailyPlan(ms, settings, today, lcg(1)).items
    expect(items.map((i) => i.meaningId)).toEqual([4, 3, 1, 2])
    expect(items.map((i) => i.kind)).toEqual(['review', 'review', 'learning', 'learning'])
  })

  it('adjacency property: never adjacent when an arrangement exists; always a permutation', () => {
    const rng = lcg(20261017)
    const big: Settings = { dailyLearning: 100, queueSize: 100, shuffleSession: false, varyPrompt: false }
    let checked = 0
    for (let run = 0; run < 200; run++) {
      const nWords = 1 + Math.floor(rng() * 4)
      const n = 2 + Math.floor(rng() * 11)
      const ms: Meaning[] = []
      for (let k = 0; k < n; k++) {
        const id = run * 100 + k + 1
        const wordId = 1000 + Math.floor(rng() * nWords)
        const base =
          rng() < 0.5
            ? due(id, `2026-10-${String(1 + Math.floor(rng() * 17)).padStart(2, '0')}`)
            : learning(id, { lastAskedDate: `2026-10-${String(1 + Math.floor(rng() * 16)).padStart(2, '0')}` })
        ms.push({ ...base, wordId })
      }
      const items = buildDailyPlan(ms, big, today, lcg(1)).items
      expect(items.map((i) => i.meaningId).sort((a, b) => a - b)).toEqual(
        ms.map((m) => m.id).sort((a, b) => a - b),
      )
      const counts = new Map<number, number>()
      for (const m of ms) counts.set(m.wordId, (counts.get(m.wordId) ?? 0) + 1)
      if (Math.max(...counts.values()) <= Math.ceil(n / 2)) {
        checked++
        noAdjacent(items)
      }
    }
    expect(checked).toBeGreaterThan(50)
  })
})

describe('shuffled plan', () => {
  const shuffled: Settings = { ...settings, shuffleSession: true, dailyLearning: 4 }
  const fixture = (): Meaning[] => [
    ...[1, 2, 3, 4, 5].map((i) => due(i, `2026-10-1${i}`)),
    ...[11, 12, 13, 14, 15, 16].map((i) => learning(i, { lastAskedDate: `2026-10-0${i - 10}` })),
    meaning({ id: 21, createdAt: '2026-10-01T00:00:00Z' }),
    meaning({ id: 22, createdAt: '2026-10-02T00:00:00Z' }),
  ]
  const byId = (items: PlanItem[]) => [...items].sort((a, b) => a.meaningId - b.meaningId)

  it('same promote list and same items as unshuffled', () => {
    const plain = buildDailyPlan(fixture(), { ...shuffled, shuffleSession: false }, today, lcg(1))
    for (let seed = 1; seed <= 20; seed++) {
      const mixed = buildDailyPlan(fixture(), shuffled, today, lcg(seed))
      expect(mixed.promote).toEqual(plain.promote)
      expect(byId(mixed.items)).toEqual(byId(plain.items))
    }
  })

  it('mixes reviews with learning', () => {
    const mixedSomewhere = Array.from({ length: 20 }, (_, i) => buildDailyPlan(fixture(), shuffled, today, lcg(i + 1)).items).some(
      (items) => items.findIndex((it) => it.kind !== 'review') < items.map((it) => it.kind).lastIndexOf('review'),
    )
    expect(mixedSomewhere).toBe(true)
  })

  it('different seeds give different orders', () => {
    const order = (seed: number) => buildDailyPlan(fixture(), shuffled, today, lcg(seed)).items.map((i) => i.meaningId)
    expect(order(1)).not.toEqual(order(2))
  })

  it('unshuffled order ignores the rng', () => {
    const plain = { ...shuffled, shuffleSession: false }
    expect(buildDailyPlan(fixture(), plain, today, lcg(1)).items).toEqual(buildDailyPlan(fixture(), plain, today, lcg(2)).items)
  })

  it('never puts two meanings of one word next to each other', () => {
    const ms = [
      { ...due(1, '2026-10-10'), wordId: 500 },
      { ...due(2, '2026-10-11'), wordId: 500 },
      { ...learning(3), wordId: 500 },
      due(4, '2026-10-12'),
      due(5, '2026-10-13'),
      learning(6),
      learning(7),
      learning(8),
    ]
    for (let seed = 1; seed <= 20; seed++) {
      noAdjacent(buildDailyPlan(ms, { ...shuffled, dailyLearning: 10 }, today, lcg(seed)).items)
    }
  })
})
