import type { AnswerResult, Meaning, Word } from '../types'
import { ALMOST_MIN_LENGTH } from './constants'
import { normalizeAnswer } from './normalize'
import { isOneEdit } from './typo'

/**
 * `wrong.expected` is the target word's text. `almost.expected` is the accepted form
 * (the word's text or an also-accept form) that the answer was one edit away from.
 */
export type CheckResult =
  | { kind: 'correct' }
  | { kind: 'almost'; expected: string }
  | { kind: 'another-word'; wordId: number }
  | { kind: 'wrong'; expected: string }

/** The word's text plus the also-accept forms of all its meanings (trimmed, empties dropped, de-duplicated). */
export function acceptedForms(word: Word): string[] {
  const forms = [word.text, ...word.meanings.flatMap((m) => m.alsoAccept)]
    .map((f) => f.trim())
    .filter((f) => f !== '')
  return [...new Set(forms)]
}

export function checkWritten(raw: string, target: Meaning, words: Word[]): CheckResult {
  const targetWord = words.find((w) => w.id === target.wordId)
  const expected = targetWord?.text ?? ''
  const wrong: CheckResult = { kind: 'wrong', expected }
  if (!targetWord) return wrong

  const targetStrip = target.partOfSpeech === 'verb'
  const answerPlain = normalizeAnswer(raw)
  const answerStripped = normalizeAnswer(raw, { stripTo: true })
  if (answerPlain === '') return wrong

  const answer = targetStrip ? answerStripped : answerPlain
  const forms = acceptedForms(targetWord)
    .map((original) => ({ original, norm: normalizeAnswer(original, { stripTo: targetStrip }) }))
    .filter((f) => f.norm !== '')
  if (forms.some((f) => f.norm === answer)) return { kind: 'correct' }

  for (const other of words) {
    if (other.id === targetWord.id) continue
    const strip = other.meanings.some((m) => m.partOfSpeech === 'verb')
    const otherAnswer = strip ? answerStripped : answerPlain
    const otherForms = acceptedForms(other)
      .map((f) => normalizeAnswer(f, { stripTo: strip }))
      .filter((f) => f !== '')
    if (otherForms.includes(otherAnswer)) return { kind: 'another-word', wordId: other.id }
  }

  if (normalizeAnswer(targetWord.text, { stripTo: targetStrip }).length >= ALMOST_MIN_LENGTH) {
    const near = forms.find((f) => f.norm.length >= ALMOST_MIN_LENGTH && isOneEdit(answer, f.norm))
    if (near) return { kind: 'almost', expected: near.original }
  }
  return wrong
}

export function checkChoice(chosenWordId: number, target: Meaning): AnswerResult {
  return chosenWordId === target.wordId ? 'correct' : 'wrong'
}

export function toAnswerResult(r: CheckResult): AnswerResult | null {
  return r.kind === 'another-word' ? null : r.kind
}
