import type { AnswerResult, Meaning, Word } from '../types'
import { ALMOST_MIN_LENGTH } from './constants'
import { normalizeAnswer } from './normalize'
import { isOneEdit } from './typo'

export type CheckResult =
  | { kind: 'correct' }
  | { kind: 'almost'; expected: string }
  | { kind: 'another-word'; wordId: number }
  | { kind: 'wrong'; expected: string }

export function acceptedForms(word: Word, meaning: Meaning): string[] {
  return [word.text, ...meaning.alsoAccept].filter((f) => f.trim() !== '')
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
  const forms = acceptedForms(targetWord, target)
    .map((f) => normalizeAnswer(f, { stripTo: targetStrip }))
    .filter((f) => f !== '')
  if (forms.includes(answer)) return { kind: 'correct' }

  for (const other of words) {
    if (other.id === targetWord.id) continue
    const strip = other.meanings.some((m) => m.partOfSpeech === 'verb')
    const otherAnswer = strip ? answerStripped : answerPlain
    const otherForms = [other.text, ...other.meanings.flatMap((m) => m.alsoAccept)]
      .map((f) => normalizeAnswer(f, { stripTo: strip }))
      .filter((f) => f !== '')
    if (otherForms.includes(otherAnswer)) return { kind: 'another-word', wordId: other.id }
  }

  if (
    normalizeAnswer(targetWord.text, { stripTo: targetStrip }).length >= ALMOST_MIN_LENGTH &&
    forms.some((f) => f.length >= ALMOST_MIN_LENGTH && isOneEdit(answer, f))
  ) {
    return { kind: 'almost', expected }
  }
  return wrong
}

export function checkChoice(chosenWordId: number, target: Meaning): AnswerResult {
  return chosenWordId === target.wordId ? 'correct' : 'wrong'
}

export function toAnswerResult(r: CheckResult): AnswerResult | null {
  return r.kind === 'another-word' ? null : r.kind
}
