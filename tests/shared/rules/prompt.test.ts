import { describe, expect, it } from 'vitest'
import { pickPrompt, promptVariants } from '../../../src/shared/rules/prompt'
import { meaning } from '../factories'

function seq(values: number[]): () => number {
  let i = 0
  return () => values[i++ % values.length]
}

const forms = ['reluctant']

describe('promptVariants', () => {
  it('description only when there are no examples or hints', () => {
    const m = meaning({ description: 'unwilling to act' })
    expect(promptVariants(m, forms)).toEqual([{ kind: 'description' }])
    expect(pickPrompt(m, forms, () => 0.99)).toEqual({ kind: 'description' })
  })

  it('offers each blanked example', () => {
    const m = meaning({ description: 'unwilling', examples: ['She was reluctant to go.', 'A Reluctant smile.'] })
    expect(promptVariants(m, forms)).toEqual([
      { kind: 'description' },
      { kind: 'example', text: 'She was ______ to go.' },
      { kind: 'example', text: 'A ______ smile.' },
    ])
  })

  it('skips an example the word cannot be blanked in', () => {
    const m = meaning({ description: 'move fast', examples: ['He ran away.'] })
    expect(promptVariants(m, ['run'])).toEqual([{ kind: 'description' }])
  })

  it('offers translation when the description has a hint', () => {
    expect(promptVariants(meaning({ description: 'unwilling [неохочий] to act' }), forms)).toEqual([
      { kind: 'description' },
      { kind: 'translation', hints: ['неохочий'] },
    ])
    expect(promptVariants(meaning({ description: 'a [берег] or [банк]' }), ['bank'])).toContainEqual({
      kind: 'translation',
      hints: ['берег', 'банк'],
    })
  })

  it('ignores blank hints', () => {
    expect(promptVariants(meaning({ description: 'unwilling [ ] to act' }), forms)).toEqual([{ kind: 'description' }])
  })
})

describe('pickPrompt', () => {
  const m = meaning({
    description: 'unwilling [неохочий]',
    examples: ['reluctant one', 'reluctant two', 'reluctant three'],
  })

  it('picks kinds uniformly, not weighted by example count', () => {
    expect(pickPrompt(m, forms, seq([0])).kind).toBe('description')
    expect(pickPrompt(m, forms, seq([0.5, 0])).kind).toBe('example')
    expect(pickPrompt(m, forms, seq([0.99])).kind).toBe('translation')
  })

  it('picks the example with a second rng call', () => {
    expect(pickPrompt(m, forms, seq([0.5, 0.7]))).toEqual({ kind: 'example', text: '______ three' })
    expect(pickPrompt(m, forms, seq([0.5, 0]))).toEqual({ kind: 'example', text: '______ one' })
  })
})
