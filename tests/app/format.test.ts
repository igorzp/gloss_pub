import { describe, expect, it } from 'vitest'
import { formatDate, stageBadge, stageChip, stageTone } from '../../src/app/format'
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

describe('stageTone', () => {
  it('maps each stage', () => {
    expect(stageTone(progress())).toBe('new')
    expect(stageTone(progress({ stage: 'learning', level: 2 }))).toBe('learning')
    expect(stageTone(progress({ stage: 'review' }))).toBe('review')
    expect(stageTone(progress({ stage: 'known' }))).toBe('known')
  })
})

describe('stageChip', () => {
  it('adds the due date for review', () =>
    expect(stageChip(progress({ stage: 'review', dueDate: '2026-10-21' }), '2026-10-17')).toBe('Review · Oct 21'))
  it('has no date for review without a due date', () =>
    expect(stageChip(progress({ stage: 'review', dueDate: null }), '2026-10-17')).toBe('Review'))
  it('is the plain badge for other stages', () => {
    expect(stageChip(progress({ stage: 'learning', level: 2, dueDate: '2026-10-21' }), '2026-10-17')).toBe('Learning L2')
    expect(stageChip(progress({ stage: 'known', dueDate: '2026-10-21' }), '2026-10-17')).toBe('Known')
  })
})
