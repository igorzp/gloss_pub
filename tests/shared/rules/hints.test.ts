import { splitDescription, translationHints, stripHints, writeHints } from '../../../src/shared/rules/hints'

describe('splitDescription', () => {
  it('splits text and hints', () => {
    expect(splitDescription('unwilling and hesitant [неохочий] to do something')).toEqual([
      { kind: 'text', text: 'unwilling and hesitant ' },
      { kind: 'hint', text: 'неохочий' },
      { kind: 'text', text: ' to do something' },
    ])
  })
  it('treats an unclosed bracket as text', () => {
    expect(splitDescription('hesitant [неохочий')).toEqual([{ kind: 'text', text: 'hesitant [неохочий' }])
  })
})

describe('translationHints', () => {
  it('collects all hints', () => {
    expect(translationHints('a [x] b [y]')).toEqual(['x', 'y'])
  })
  it('ignores unclosed and empty brackets', () => {
    expect(translationHints('hesitant [неохочий')).toEqual([])
    expect(translationHints('empty [] here')).toEqual([])
  })
})

describe('stripHints', () => {
  it('removes hints and collapses spaces', () => {
    expect(stripHints('unwilling [неохочий] to act')).toBe('unwilling to act')
  })
})

describe('writeHints', () => {
  it('builds first letter, pattern and translation', () => {
    expect(writeHints('reluctant', 'unwilling [неохочий]')).toEqual({
      firstLetter: 'r',
      lengthPattern: 'r _ _ _ _ _ _ _ _',
      letterCount: 9,
      translation: 'неохочий',
    })
  })
  it('keeps spaces and has null translation without hints', () => {
    const h = writeHints('give up', 'stop')
    expect(h.lengthPattern).toBe('g _ _ _   _ _')
    expect(h.letterCount).toBe(6)
    expect(h.translation).toBeNull()
  })
})
