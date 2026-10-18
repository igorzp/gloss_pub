import { describe, expect, it } from 'vitest'
import { computeStats } from '../../src/app/stats'
import { meaning, progress, word } from './fixtures'

const m = (id: number, wordId: number, stage: 'new' | 'learning' | 'review' | 'known', c: number, w: number, d = 'd') =>
  meaning({ id, wordId, description: d, progress: progress({ stage, correctCount: c, wrongCount: w }) })

const words = [
  word(1, 'alpha', [m(10, 1, 'new', 0, 0), m(11, 1, 'learning', 2, 3, 'a [hint] thing')]),
  word(2, 'beta', [m(20, 2, 'review', 5, 3), m(21, 2, 'known', 9, 1)]),
  word(3, 'gamma', [m(30, 3, 'learning', 1, 3), m(31, 3, 'review', 4, 0)]),
]

describe('computeStats', () => {
  it('counts stages and totals', () => {
    const s = computeStats(words)
    expect(s.stages).toEqual({ new: 1, learning: 2, review: 2, known: 1 })
    expect(s.totals).toEqual({ correct: 21, wrong: 10 })
  })

  it('orders most missed by wrong desc, correct asc, id; strips hints', () => {
    const s = computeStats(words)
    expect(s.mostMissed.map((x) => x.meaningId)).toEqual([30, 11, 20, 21])
    expect(s.mostMissed[1]).toEqual({
      meaningId: 11, wordId: 1, wordText: 'alpha', description: 'a thing', wrongCount: 3, correctCount: 2,
    })
  })

  it('breaks full ties by meaning id and caps at limit', () => {
    const tie = [word(1, 'x', [m(2, 1, 'new', 1, 2), m(1, 1, 'new', 1, 2), m(3, 1, 'new', 1, 2)])]
    expect(computeStats(tie).mostMissed.map((x) => x.meaningId)).toEqual([1, 2, 3])
    expect(computeStats(tie, 2).mostMissed.map((x) => x.meaningId)).toEqual([1, 2])
  })

  it('is all zero with no words', () => {
    expect(computeStats([])).toEqual({
      stages: { new: 0, learning: 0, review: 0, known: 0 }, mostMissed: [], totals: { correct: 0, wrong: 0 },
    })
  })
})
