import { describe, expect, it } from 'vitest'
import { emptyMeaningForm, formFromWord, meaningInputFromForm, validateForm } from '../../src/app/wordForm'
import { meaning, word } from './fixtures'

describe('wordForm', () => {
  it('meaningInputFromForm parses and trims', () => {
    expect(
      meaningInputFromForm({ id: null, partOfSpeech: '', description: ' x ', examplesText: 'a\n\n b \r\n', alsoAcceptText: 'ran, run,' }),
    ).toEqual({ partOfSpeech: null, description: 'x', examples: ['a', 'b'], alsoAccept: ['ran', 'run'] })
  })

  it('keeps a part of speech', () => {
    expect(meaningInputFromForm({ ...emptyMeaningForm(), partOfSpeech: 'verb', description: 'd' }).partOfSpeech).toBe('verb')
  })

  it('formFromWord round-trips', () => {
    const w = word(5, 'run', [
      meaning({ id: 9, partOfSpeech: 'verb', description: 'move fast', examples: ['I run.', 'He runs.'], alsoAccept: ['ran', 'running'] }),
    ])
    const f = formFromWord(w)
    expect(f).toEqual({
      text: 'run',
      meanings: [{ id: 9, partOfSpeech: 'verb', description: 'move fast', examplesText: 'I run.\nHe runs.', alsoAcceptText: 'ran, running' }],
    })
    expect(meaningInputFromForm(f.meanings[0])).toEqual({
      partOfSpeech: 'verb', description: 'move fast', examples: ['I run.', 'He runs.'], alsoAccept: ['ran', 'running'],
    })
  })

  it('validateForm reports missing fields', () => {
    expect(validateForm({ text: ' ', meanings: [emptyMeaningForm()] })).toEqual([
      'Word is required',
      'Meaning 1: description is required',
    ])
    expect(validateForm({ text: 'a', meanings: [{ ...emptyMeaningForm(), description: 'x' }] })).toEqual([])
  })

  it('validateForm mirrors the server limits', () => {
    const ok = { ...emptyMeaningForm(), description: 'x' }
    expect(validateForm({ text: 'a'.repeat(101), meanings: [ok] })).toEqual(['Word is too long (max 100)'])
    expect(validateForm({ text: 'a', meanings: Array.from({ length: 21 }, () => ok) })).toEqual([
      'Too many meanings (max 20)',
    ])
    expect(
      validateForm({
        text: 'a',
        meanings: [
          ok,
          {
            ...ok,
            description: 'd'.repeat(2001),
            examplesText: 'e'.repeat(501),
            alsoAcceptText: Array.from({ length: 21 }, (_, i) => `f${i}`).join(', '),
          },
          { ...ok, examplesText: Array.from({ length: 21 }, (_, i) => `e${i}`).join('\n') },
        ],
      }),
    ).toEqual([
      'Meaning 2: description is too long (max 2000)',
      'Meaning 2: example is too long (max 500)',
      'Meaning 2: too many also-accept forms (max 20)',
      'Meaning 3: too many examples (max 20)',
    ])
  })
})
