import { describe, expect, it } from 'vitest'
import { formatDate, stageBadge } from '../../src/app/format'
import { progress } from './fixtures'

describe('stageBadge', () => {
  it('maps each stage', () => {
    expect(stageBadge(progress())).toBe('New')
    expect(stageBadge(progress({ stage: 'learning', level: 1 }))).toBe('Learning L1')
    expect(stageBadge(progress({ stage: 'learning', level: 2 }))).toBe('Learning L2')
    expect(stageBadge(progress({ stage: 'review' }))).toBe('Review')
    expect(stageBadge(progress({ stage: 'known' }))).toBe('Known')
  })
})

describe('formatDate', () => {
  it('omits the year in the current year', () => expect(formatDate('2026-10-20', '2026-10-17')).toBe('Oct 20'))
  it('includes the year otherwise', () => expect(formatDate('2027-01-15', '2026-10-17')).toBe('Jan 15, 2027'))
})
