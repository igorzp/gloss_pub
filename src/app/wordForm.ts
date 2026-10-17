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
  if (f.text.trim() === '') issues.push('Word is required')
  f.meanings.forEach((m, i) => {
    if (m.description.trim() === '') issues.push(`Meaning ${i + 1}: description is required`)
  })
  return issues
}
