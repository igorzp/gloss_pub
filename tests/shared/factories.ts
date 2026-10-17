import type { Meaning, Progress, Word } from '../../src/shared/types'

export function newProgress(overrides: Partial<Progress> = {}): Progress {
  return {
    stage: 'new',
    level: null,
    levelCorrect: 0,
    reviewStep: null,
    dueDate: null,
    lastCountedDate: null,
    learnNextAt: null,
    enteredLearningDate: null,
    lastAskedDate: null,
    firstStudiedDate: null,
    graduatedDate: null,
    correctCount: 0,
    wrongCount: 0,
    ...overrides,
  }
}

let nextMeaningId = 1

export function meaning(
  overrides: Partial<Omit<Meaning, 'progress'>> & { progress?: Partial<Progress> } = {},
): Meaning {
  const { progress, ...rest } = overrides
  const id = rest.id ?? nextMeaningId++
  return {
    id,
    wordId: id,
    position: 0,
    partOfSpeech: null,
    description: '',
    examples: [],
    alsoAccept: [],
    createdAt: '2026-10-17T00:00:00.000Z',
    ...rest,
    progress: newProgress(progress),
  }
}

export function word(text: string, meanings: Meaning[]): Word {
  const id = meanings[0]?.wordId ?? nextMeaningId++
  return {
    id,
    text,
    createdAt: '2026-10-17T00:00:00.000Z',
    meanings: meanings.map((m) => ({ ...m, wordId: id })),
  }
}
