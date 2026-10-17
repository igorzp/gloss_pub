import { describe, it, expect } from 'vitest'
import { addDays, isLocalDate } from '../../../src/shared/rules/dates'

describe('addDays', () => {
  it('adds one day within a month', () => {
    expect(addDays('2026-10-17', 1)).toBe('2026-10-18')
  })

  it('crosses a year boundary', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('handles leap day', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })

  it('adds many days across a month boundary', () => {
    expect(addDays('2026-03-28', 30)).toBe('2026-04-27')
  })
})

describe('isLocalDate', () => {
  it('accepts a valid YYYY-MM-DD date', () => {
    expect(isLocalDate('2026-10-17')).toBe(true)
  })

  it('rejects an invalid month', () => {
    expect(isLocalDate('2026-13-01')).toBe(false)
  })

  it('rejects a day-first format', () => {
    expect(isLocalDate('17-10-2026')).toBe(false)
  })

  it('rejects an empty string', () => {
    expect(isLocalDate('')).toBe(false)
  })
})
