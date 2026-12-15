import { describe, expect, it } from 'vitest'
import { pickPrompt, promptVariants } from '../../../src/shared/rules/prompt'
import { meaning, word } from '../factories'

function seq(values: number[]): () => number {
  let i = 0
  return () => values[i++ % values.length]
}

const forms = ['reluctant']

describe('promptVariants', () => {
  it('description only when there are no examples or hints', () => {
    const m = meaning({ description: 'unwilling to act' })
    expect(promptVariants(m, forms, [])).toEqual([{ kind: 'description' }])
    expect(pickPrompt(m, forms, [], () => 0.99)).toEqual({ kind: 'description' })
  })

  it('keeps the original index after filtering examples', () => {
    const m = meaning({ description: 'move fast', examples: ['No match.', 'I run.', 'I ran.'] })
    for (const index of [1, 2]) {
      expect(pickPrompt(m, ['run', 'ran'], [], seq([0.9, index - 1]))).toEqual({
        kind: 'example', text: 'I ______.', exampleIndex: index,
      })
    }
  })

  it('offers each blanked example', () => {
    const m = meaning({ description: 'unwilling', examples: ['She was reluctant to go.', 'A Reluctant smile.'] })
    expect(promptVariants(m, forms, [])).toEqual([
      { kind: 'description' },
      { kind: 'example', exampleIndex: 0, text: 'She was ______ to go.' },
      { kind: 'example', exampleIndex: 1, text: 'A ______ smile.' },
    ])
  })

  it('skips an example the word cannot be blanked in', () => {
    const m = meaning({ description: 'move fast', examples: ['He ran away.'] })
    expect(promptVariants(m, ['run'], [])).toEqual([{ kind: 'description' }])
  })

  it('offers translation when the description has a hint', () => {
    expect(promptVariants(meaning({ description: 'unwilling [неохочий] to act' }), forms, [])).toEqual([
      { kind: 'description' },
      { kind: 'translation', hints: ['неохочий'] },
    ])
    expect(promptVariants(meaning({ description: 'a [берег] or [банк]' }), ['bank'], [])).toContainEqual({
      kind: 'translation',
      hints: ['берег', 'банк'],
    })
  })

  it('skips an example that still shows a form after blanking', () => {
    const m = meaning({
      description: 'unwilling',
      examples: ['Reluctantly, she was reluctant to go.', 'He was reluctant.'],
    })
    expect(promptVariants(m, forms, [])).toEqual([{ kind: 'description' }, { kind: 'example', exampleIndex: 1, text: 'He was ______.' }])
    const run = meaning({ description: 'move fast', examples: ['I run daily; running helps.'] })
    expect(promptVariants(run, ['run'], [])).toEqual([{ kind: 'description' }])
    const look = meaning({ description: 'care for', examples: ["Look after it, she looks after him"] })
    expect(promptVariants(look, ['look after'], [])).toEqual([{ kind: 'description' }])
  })

  it('no translation prompt when another word shares a hint', () => {
    const m = meaning({ id: 1, wordId: 1, description: 'unwilling [неохочий]' })
    const loath = word('loath', [meaning({ id: 2, wordId: 2, description: 'not willing [ Неохочий ]' })])
    const other = word('eager', [meaning({ id: 3, wordId: 3, description: 'keen [охочий]' })])
    expect(promptVariants(m, forms, [word('reluctant', [m]), loath])).toEqual([{ kind: 'description' }])
    expect(promptVariants(m, forms, [word('reluctant', [m]), other])).toContainEqual({ kind: 'translation', hints: ['неохочий'] })
  })

  it('a hint shared with another meaning of the same word still counts', () => {
    const m = meaning({ id: 1, wordId: 1, description: 'a [банк]' })
    const same = word('bank', [m, meaning({ id: 4, wordId: 1, description: 'b [банк]' })])
    expect(promptVariants(m, ['bank'], [same])).toContainEqual({ kind: 'translation', hints: ['банк'] })
  })

  it('no translation prompt when a hint is the word itself', () => {
    const m = meaning({ description: 'a feeling of having been here [Déjà vu]' })
    expect(promptVariants(m, ['déjà vu'], [])).toEqual([{ kind: 'description' }])
  })

  it('ignores blank hints', () => {
    expect(promptVariants(meaning({ description: 'unwilling [ ] to act' }), forms, [])).toEqual([{ kind: 'description' }])
  })
})

describe('pickPrompt', () => {
  const m = meaning({
    description: 'unwilling [неохочий]',
    examples: ['reluctant one', 'reluctant two', 'reluctant three'],
  })

  it('picks kinds uniformly, not weighted by example count', () => {
    expect(pickPrompt(m, forms, [], seq([0])).kind).toBe('description')
    expect(pickPrompt(m, forms, [], seq([0.5, 0])).kind).toBe('example')
    expect(pickPrompt(m, forms, [], seq([0.99])).kind).toBe('translation')
  })

  it('picks the example with a second rng call', () => {
    expect(pickPrompt(m, forms, [], seq([0.5, 0.7]))).toEqual({ kind: 'example', exampleIndex: 2, text: '______ three' })
    expect(pickPrompt(m, forms, [], seq([0.5, 0]))).toEqual({ kind: 'example', exampleIndex: 0, text: '______ one' })
  })
})

it('skips the previous kind only when another is eligible', () => {
  const m = meaning({ wordId: 1, description: 'unwilling [неохочий]', examples: ['reluctant one', 'reluctant two'] })
  expect(pickPrompt(m, forms, [], seq([0, 0]), 'description')).toMatchObject({ kind: 'example', exampleIndex: 0 })
  expect(pickPrompt(m, forms, [], seq([0.49, 0.9]), 'description')).toMatchObject({ kind: 'example', exampleIndex: 1 })
  expect(pickPrompt(m, forms, [], seq([0.5, 0]), 'description').kind).toBe('translation')
  const two = { ...m, examples: [] }
  expect(pickPrompt(two, forms, [], () => 0, 'description').kind).toBe('translation')
  expect(pickPrompt(two, forms, [], () => 0.9, 'translation').kind).toBe('description')
  const other = word('loath', [meaning({ wordId: 2, description: 'also [неохочий]' })])
  expect(pickPrompt(two, forms, [other], () => 0.9, 'description').kind).toBe('description')
  expect(pickPrompt(m, forms, [other], () => 0.9, 'translation').kind).toBe('example')
})
