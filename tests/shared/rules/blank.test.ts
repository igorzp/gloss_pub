import { blankExamples } from '../../../src/shared/rules/blank'

describe('blankExamples', () => {
  it('blanks a form', () => {
    expect(blankExamples(['She was reluctant to leave.'], ['reluctant'])).toEqual(['She was ______ to leave.'])
  })
  it('is case-insensitive and prefers longer forms', () => {
    expect(blankExamples(['Reluctantly, she left. Reluctant!'], ['reluctant', 'reluctantly'])).toEqual([
      '______, she left. ______!',
    ])
  })
  it('matches whole words only', () => {
    expect(blankExamples(['The banker went to the bank.'], ['bank'])).toEqual(['The banker went to the ______.'])
  })
  it('handles apostrophes and hyphens', () => {
    expect(blankExamples(["It's five o'clock."], ["o'clock"])).toEqual(["It's five ______."])
    expect(blankExamples(['Their well-being matters.'], ['well-being'])).toEqual(['Their ______ matters.'])
  })
  it('escapes regex characters', () => {
    expect(blankExamples(['I love C++ a lot.'], ['C++'])).toEqual(['I love ______ a lot.'])
  })
  it('ignores empty forms and picks matching phrase', () => {
    expect(blankExamples(['He gave up.'], ['give up', 'gave up', ''])).toEqual(['He ______.'])
  })
  it('matches any apostrophe variant', () => {
    expect(blankExamples(['At five o’clock.'], ["o'clock"])).toEqual(['At five ______.'])
  })
  it('trims forms', () => {
    expect(blankExamples(['I run daily.'], [' run'])).toEqual(['I ______ daily.'])
  })
  it('matches any whitespace run inside a phrase', () => {
    expect(blankExamples(['He gave  up.'], ['gave up'])).toEqual(['He ______.'])
  })
  it('uses Unicode letter/number word boundaries', () => {
    expect(blankExamples(['банк bank'], ['bank'])).toEqual(['банк ______'])
    expect(blankExamples(['bank2 bank'], ['bank'])).toEqual(['bank2 ______'])
  })
})
