import { parseAlsoAccept, parseExamples } from '../../../src/shared/rules/fields'

describe('parseAlsoAccept', () => {
  it('splits on commas, trims and drops empties', () => {
    expect(parseAlsoAccept(' ran, running ,,runs, ')).toEqual(['ran', 'running', 'runs'])
  })
  it('handles a trailing comma', () => {
    expect(parseAlsoAccept('ran,')).toEqual(['ran'])
  })
  it('returns [] for blank text', () => {
    expect(parseAlsoAccept('')).toEqual([])
    expect(parseAlsoAccept('  ,  ')).toEqual([])
  })
})

describe('parseExamples', () => {
  it('splits on lines, trims and drops blank lines', () => {
    expect(parseExamples('  I run daily. \n\n   \nShe ran home.\n')).toEqual(['I run daily.', 'She ran home.'])
  })
  it('handles \\r\\n line endings', () => {
    expect(parseExamples('One.\r\nTwo.\r\n\r\nThree.')).toEqual(['One.', 'Two.', 'Three.'])
  })
  it('returns [] for blank text', () => {
    expect(parseExamples('')).toEqual([])
    expect(parseExamples('\r\n\n')).toEqual([])
  })
})
