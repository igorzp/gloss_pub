import type { Meaning, Progress, Word } from '../../src/shared/types'

export function progress(over: Partial<Progress> = {}): Progress {
  return {
    stage: 'new', level: null, levelCorrect: 0, reviewStep: null, dueDate: null, lastCountedDate: null,
    learnNextAt: null, enteredLearningDate: null, lastAskedDate: null, firstStudiedDate: null,
    graduatedDate: null, correctCount: 0, wrongCount: 0, ...over,
  }
}

export function meaning(over: Partial<Meaning> = {}): Meaning {
  return {
    id: 1, wordId: 1, position: 1, partOfSpeech: null, description: 'd', examples: [], alsoAccept: [],
    createdAt: '2026-10-17T00:00:00Z', progress: progress(), ...over,
  }
}

export function word(id: number, text: string, meanings: Meaning[] = [meaning({ wordId: id })]): Word {
  return { id, text, createdAt: '2026-10-17T00:00:00Z', meanings }
}
