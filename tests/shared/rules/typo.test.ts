import { isOneEdit } from '../../../src/shared/rules/typo'

describe('isOneEdit', () => {
  it.each([
    ['reluctant', 'reluctnt'],
    ['reluctant', 'reluctants'],
    ['reluctant', 'reluctent'],
    ['reluctant', 'relucatnt'],
  ])('%s -> %s is one edit', (a, b) => {
    expect(isOneEdit(a, b)).toBe(true)
  })
  it('identical strings are not an edit', () => {
    expect(isOneEdit('reluctant', 'reluctant')).toBe(false)
  })
  it('two edits are not one edit', () => {
    expect(isOneEdit('reluctant', 'relcutnat')).toBe(false)
  })
})
