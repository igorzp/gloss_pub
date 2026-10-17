import { parseAlsoAccept, parseExamples } from '../shared/rules/fields'
import type { MeaningInput } from '../shared/api'
import type { PartOfSpeech, Word } from '../shared/types'

export interface MeaningForm {
  id: number | null
  partOfSpeech: PartOfSpeech | ''
  description: string
  examplesText: string
  alsoAcceptText: string
}
export interface WordForm {
  text: string
  meanings: MeaningForm[]
}

export function emptyMeaningForm(): MeaningForm {
  return { id: null, partOfSpeech: '', description: '', examplesText: '', alsoAcceptText: '' }
}

export function formFromWord(w: Word): WordForm {
  return {
    text: w.text,
    meanings: w.meanings.map((m) => ({
      id: m.id,
      partOfSpeech: m.partOfSpeech ?? '',
      description: m.description,
      examplesText: m.examples.join('\n'),
      alsoAcceptText: m.alsoAccept.join(', '),
    })),
  }
}

export function meaningInputFromForm(m: MeaningForm): MeaningInput {
  return {
    partOfSpeech: m.partOfSpeech === '' ? null : m.partOfSpeech,
    description: m.description.trim(),
    examples: parseExamples(m.examplesText),
    alsoAccept: parseAlsoAccept(m.alsoAcceptText),
  }
}

export function validateForm(f: WordForm): string[] {
  const issues: string[] = []
  const text = f.text.trim()
  if (text === '') issues.push('Word is required')
  else if (text.length > 100) issues.push('Word is too long (max 100)')
  if (f.meanings.length > 20) issues.push('Too many meanings (max 20)')
  f.meanings.forEach((m, i) => {
    const n = i + 1
    const description = m.description.trim()
    if (description === '') issues.push(`Meaning ${n}: description is required`)
    else if (description.length > 2000) issues.push(`Meaning ${n}: description is too long (max 2000)`)
    const examples = parseExamples(m.examplesText)
    if (examples.some((e) => e.length > 500)) issues.push(`Meaning ${n}: example is too long (max 500)`)
    if (examples.length > 20) issues.push(`Meaning ${n}: too many examples (max 20)`)
    if (parseAlsoAccept(m.alsoAcceptText).length > 20) {
      issues.push(`Meaning ${n}: too many also-accept forms (max 20)`)
    }
  })
  return issues
}
