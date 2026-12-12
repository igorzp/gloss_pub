export type LocalDate = string // 'YYYY-MM-DD'
export type PartOfSpeech = 'noun' | 'verb' | 'adjective' | 'adverb' | 'phrase' | 'other'
export type Stage = 'new' | 'learning' | 'review' | 'known'
export interface Progress {
  stage: Stage
  level: 1 | 2 | null            // set while learning
  levelCorrect: number
  reviewStep: number | null      // 0..4 index into REVIEW_INTERVALS while in review
  dueDate: LocalDate | null
  lastCountedDate: LocalDate | null
  learnNextAt: string | null     // ISO timestamp
  enteredLearningDate: LocalDate | null
  lastAskedDate: LocalDate | null
  firstStudiedDate: LocalDate | null
  graduatedDate: LocalDate | null
  correctCount: number
  wrongCount: number
}
export interface Meaning {
  id: number; wordId: number; position: number
  partOfSpeech: PartOfSpeech | null
  description: string; examples: string[]; alsoAccept: string[]
  createdAt: string; progress: Progress
}
export interface Word { id: number; text: string; createdAt: string; meanings: Meaning[] }
export interface Settings { dailyLearning: number; queueSize: number; shuffleSession: boolean; varyPrompt: boolean }
export type AnswerResult = 'correct' | 'almost' | 'wrong'
export type CardMode = 'choose' | 'write'
