import { describe, expect, it } from 'vitest'
import { buildPracticeQueue, practiceMeanings } from '../../src/app/practice/queue'
import { PRACTICE_SIZE } from '../../src/shared/rules/constants'
import type { Meaning, Stage, Word } from '../../src/shared/types'
import { meaning, progress, word } from './fixtures'

function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const stages: Stage[] = ['new', 'learning', 'review', 'known']

/** n words, each with `per` meanings; meaning ids are wordId * 100 + k. */
function many(n: number, per = 1, over: (m: Meaning, i: number) => Partial<Meaning> = () => ({})): Word[] {
  let i = 0
  return Array.from({ length: n }, (_, wi) => {
    const id = wi + 1
    const ms = Array.from({ length: per }, (_, k) => {
      const m = meaning({ id: id * 100 + k, wordId: id, position: k + 1, progress: progress({ stage: stages[i % 4] }) })
      return { ...m, ...over(m, i++) }
    })
    return word(id, `word${id}`, ms)
  })
}

describe('practiceMeanings', () => {
  it('known returns only Known meanings', () => {
    const words = many(8)
    const got = practiceMeanings(words, 'known')
    expect(got.length).toBe(2)
    expect(got.every((m) => m.progress.stage === 'known')).toBe(true)
  })

  it('most-missed orders by wrongCount desc, then correctCount asc, and excludes wrongCount 0', () => {
    const counts: Array<[number, number]> = [[2, 0], [0, 4], [5, 3], [5, 1]]
    const words = many(4, 1, (_m, i) => ({
      progress: progress({ wrongCount: counts[i][0], correctCount: counts[i][1] }),
    }))
    const got = practiceMeanings(words, 'most-missed')
    expect(got.map((m) => [m.progress.wrongCount, m.progress.correctCount])).toEqual([[5, 1], [5, 3], [2, 0]])
  })

  it('most-missed breaks equal counts by id', () => {
    const words = many(3, 1, () => ({ progress: progress({ wrongCount: 2, correctCount: 1 }) })).reverse()
    expect(practiceMeanings(words, 'most-missed').map((m) => m.id)).toEqual([100, 200, 300])
  })

  it('recent is ordered by createdAt desc and capped at 20 of 25', () => {
    const words = many(25, 1, (_m, i) => ({ createdAt: `2026-10-${String(i + 1).padStart(2, '0')}T00:00:00Z` }))
    const got = practiceMeanings(words, 'recent')
    expect(got.length).toBe(PRACTICE_SIZE)
    expect(got[0].createdAt).toBe('2026-10-25T00:00:00Z')
    expect(got[19].createdAt).toBe('2026-10-06T00:00:00Z')
    const dates = got.map((m) => m.createdAt)
    expect(dates).toEqual([...dates].sort().reverse())
  })
})

describe('buildPracticeQueue', () => {
  it('samples 20 of 30 meanings for all, every card practice and ungraded, keys unique', () => {
    const words = many(10, 3)
    const q = buildPracticeQueue(words, 'all', 'write', seeded(1))
    expect(q.length).toBe(20)
    expect(q.every((c) => c.practice && !c.graded && c.step === 'write')).toBe(true)
    expect(new Set(q.map((c) => c.key)).size).toBe(20)
    expect(new Set(q.map((c) => c.meaningId)).size).toBe(20)
  })

  it('gives the same order for the same seed', () => {
    const words = many(10, 3)
    const a = buildPracticeQueue(words, 'all', 'flashcard', seeded(42)).map((c) => c.key)
    const b = buildPracticeQueue(words, 'all', 'flashcard', seeded(42)).map((c) => c.key)
    expect(a).toEqual(b)
    const c = buildPracticeQueue(words, 'all', 'flashcard', seeded(43)).map((c) => c.key)
    expect(c).not.toEqual(a)
  })

  it('falls back to write for choose with 3 words', () => {
    const words = many(3, 2)
    const q = buildPracticeQueue(words, 'all', 'choose', seeded(1))
    expect(q.length).toBe(6)
    expect(q.every((c) => c.step === 'write')).toBe(true)
  })

  it('keeps choose with enough words', () => {
    const q = buildPracticeQueue(many(4), 'all', 'choose', seeded(1))
    expect(q.every((c) => c.step === 'choose')).toBe(true)
  })

  it('never puts two cards of the same word next to each other when feasible (100 seeds)', () => {
    // One word with 15 meanings plus 15 single-meaning words: some samples are infeasible.
    const big = word(1, 'big', Array.from({ length: 15 }, (_, k) => meaning({ id: 100 + k, wordId: 1, position: k + 1 })))
    const words = [big, ...many(15).map((w) => word(w.id + 1, w.text, w.meanings.map((m) => ({ ...m, id: m.id + 1000, wordId: w.id + 1 }))))]
    let feasibleRuns = 0
    for (let seed = 1; seed <= 100; seed++) {
      const q = buildPracticeQueue(words, 'all', 'write', seeded(seed))
      expect(q.length).toBe(20)
      const counts = new Map<number, number>()
      for (const c of q) counts.set(c.wordId, (counts.get(c.wordId) ?? 0) + 1)
      const feasible = Math.max(...counts.values()) <= Math.ceil(q.length / 2)
      if (!feasible) continue
      feasibleRuns++
      for (let i = 1; i < q.length; i++) expect(q[i].wordId).not.toBe(q[i - 1].wordId)
    }
    expect(feasibleRuns).toBeGreaterThan(20)
  })
})
