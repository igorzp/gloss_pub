import { checkChoice, checkWritten, toAnswerResult } from '../../../src/shared/rules/check'
import { meaning, word } from '../factories'

const bank = word('bank', [
  meaning({ partOfSpeech: 'noun' }),
  meaning({ partOfSpeech: 'noun' }),
])
const abandon = word('abandon', [meaning({ partOfSpeech: 'verb' })])
const reluctant = word('reluctant', [meaning({ alsoAccept: ['reluctantly'] })])
const cat = word('cat', [meaning()])
const band = word('band', [meaning()])
const oclock = word("o'clock", [meaning()])
const words = [bank, abandon, reluctant, cat, band, oclock]

describe('checkWritten', () => {
  it('accepts the word case-insensitively', () => {
    expect(checkWritten('Bank', bank.meanings[0], words)).toEqual({ kind: 'correct' })
  })
  it('strips "to" for verb targets', () => {
    expect(checkWritten(' to abandon ', abandon.meanings[0], words)).toEqual({ kind: 'correct' })
  })
  it('accepts alsoAccept forms', () => {
    expect(checkWritten('reluctantly', reluctant.meanings[0], words)).toEqual({ kind: 'correct' })
  })
  it('flags one typo as almost', () => {
    expect(checkWritten('reluctnt', reluctant.meanings[0], words)).toEqual({
      kind: 'almost',
      expected: 'reluctant',
    })
  })
  it('does not flag typos for short words', () => {
    expect(checkWritten('cut', cat.meanings[0], words)).toEqual({ kind: 'wrong', expected: 'cat' })
  })
  it('another word wins over almost', () => {
    expect(checkWritten('band', bank.meanings[0], words)).toEqual({
      kind: 'another-word',
      wordId: band.id,
    })
  })
  it('wrong for unrelated or non-latin input', () => {
    expect(checkWritten('банк', bank.meanings[0], words)).toEqual({ kind: 'wrong', expected: 'bank' })
  })
  it('wrong for blank input', () => {
    expect(checkWritten('   ', bank.meanings[0], words).kind).toBe('wrong')
  })
  it('empty answer never matches an empty alsoAccept', () => {
    const w = word('table', [meaning({ alsoAccept: [''] })])
    expect(checkWritten('', w.meanings[0], [w]).kind).toBe('wrong')
  })
  it('normalizes curly apostrophes', () => {
    expect(checkWritten('o’clock', oclock.meanings[0], words)).toEqual({ kind: 'correct' })
  })
})

describe('checkChoice', () => {
  it('compares word ids', () => {
    expect(checkChoice(bank.id, bank.meanings[0])).toBe('correct')
    expect(checkChoice(cat.id, bank.meanings[0])).toBe('wrong')
  })
})

describe('toAnswerResult', () => {
  it('maps results; another-word sends nothing', () => {
    expect(toAnswerResult({ kind: 'another-word', wordId: 1 })).toBeNull()
    expect(toAnswerResult({ kind: 'almost', expected: 'x' })).toBe('almost')
    expect(toAnswerResult({ kind: 'correct' })).toBe('correct')
    expect(toAnswerResult({ kind: 'wrong', expected: 'x' })).toBe('wrong')
  })
})
