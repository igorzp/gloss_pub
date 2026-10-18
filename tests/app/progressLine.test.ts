import { describe, expect, it } from 'vitest'
import { progressLine } from '../../src/app/progressLine'
import { meaning, progress } from './fixtures'

const m = (p: Parameters<typeof progress>[0]) => meaning({ progress: progress(p) })

describe('progressLine', () => {
  it.each([
    ['level-up', 'Moved to Level 2'],
    ['graduated', 'Graduated to Review'],
    ['back-to-learning', 'Back to Learning'],
    ['step-up', 'Review step up'],
    ['known', 'Now Known'],
  ] as const)('says %s in words', (transition, text) => {
    expect(progressLine({ result: 'correct', counted: true, transition, meaning: m({ stage: 'review' }) })).toBe(text)
  })

  it('counts down level 1', () => {
    const r = { result: 'correct' as const, counted: true, transition: null, meaning: m({ stage: 'learning', level: 1, levelCorrect: 1 }) }
    expect(progressLine(r)).toBe('Level 1 · 1 more correct to level 2')
  })

  it('shows the remaining count after a wrong answer in level 2', () => {
    const r = { result: 'wrong' as const, counted: false, transition: null, meaning: m({ stage: 'learning', level: 2, levelCorrect: 0 }) }
    expect(progressLine(r)).toBe('Level 2 · 2 more correct to graduate')
  })

  it('is null for a correct answer that did not count', () => {
    const r = { result: 'correct' as const, counted: false, transition: null, meaning: m({ stage: 'learning', level: 1, levelCorrect: 0 }) }
    expect(progressLine(r)).toBeNull()
  })

  it('is null for almost and outside Learning', () => {
    const almost = { result: 'almost' as const, counted: false, transition: null, meaning: m({ stage: 'learning', level: 1, levelCorrect: 0 }) }
    expect(progressLine(almost)).toBeNull()
    for (const stage of ['review', 'known'] as const) {
      expect(progressLine({ result: 'correct', counted: true, transition: null, meaning: m({ stage }) })).toBeNull()
    }
  })
})
