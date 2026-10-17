import { describe, expect, it } from 'vitest'
import { computeStreak } from '../../../src/shared/rules/streak'

const today = '2026-10-17'

describe('computeStreak', () => {
  it('is 0 with no completions', () => {
    expect(computeStreak([], today)).toBe(0)
  })
  it('counts consecutive days ending today', () => {
    expect(computeStreak(['2026-10-15', '2026-10-16', '2026-10-17'], today)).toBe(3)
  })
  it('counts days ending yesterday when today is not done yet', () => {
    expect(computeStreak(['2026-10-15', '2026-10-16'], today)).toBe(2)
  })
  it('stops at a gap', () => {
    expect(computeStreak(['2026-10-14', '2026-10-16'], today)).toBe(1)
  })
  it('is 0 when the latest completion is older than yesterday', () => {
    expect(computeStreak(['2026-10-14', '2026-10-15'], today)).toBe(0)
  })
  it('handles duplicates and unsorted input', () => {
    expect(computeStreak(['2026-10-17', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-15'], today)).toBe(3)
  })
})
