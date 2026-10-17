import { normalizeAnswer } from '../../../src/shared/rules/normalize'

describe('normalizeAnswer', () => {
  it('lowercases, trims and collapses whitespace', () => {
    expect(normalizeAnswer('  Hello   World ')).toBe('hello world')
  })
  it('maps curly apostrophes', () => {
    expect(normalizeAnswer('don’t')).toBe("don't")
  })
  it('strips a leading "to " only when asked', () => {
    expect(normalizeAnswer('to abandon', { stripTo: true })).toBe('abandon')
    expect(normalizeAnswer('to abandon')).toBe('to abandon')
    expect(normalizeAnswer('tomato', { stripTo: true })).toBe('tomato')
  })
  it('applies NFC first', () => {
    expect(normalizeAnswer('cafe\u0301')).toBe(normalizeAnswer('caf\u00e9'))
    expect(normalizeAnswer('cafe\u0301')).toBe('caf\u00e9')
  })
})
