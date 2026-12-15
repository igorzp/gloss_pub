import type { PromptKind } from './rules/prompt'
import type { PlanItemKind } from './rules/plan'
import type { Transition } from './rules/progression'
import type { AnswerResult, CardMode, LocalDate, Meaning, PartOfSpeech, Settings, Word } from './types'

export interface MeaningInput {
  partOfSpeech: PartOfSpeech | null
  description: string
  examples: string[]
  alsoAccept: string[]
}
export interface WordInput { text: string; meanings: MeaningInput[] }
export interface BootstrapResponse { words: Word[]; settings: Settings }
export interface SettingsResponse { settings: Settings }
export interface WordResponse { word: Word }
export interface CheckWordResult { text: string; known: boolean; wordId: number | null }
export interface CheckWordsResponse { results: CheckWordResult[] }
export interface BatchAddResponse { added: Word[]; skipped: Array<{ text: string; existingWordId: number | null }> }
export interface DeleteWordResponse { deletedWordId: number }
export interface DeleteMeaningResponse { word: Word | null; deletedWordId: number | null }
export type ApiErrorBody =
  | { error: 'validation'; issues: string[] } | { error: 'bad_local_date' } | { error: 'not_found' }
  | { error: 'duplicate_word'; word: Word } | { error: 'not_new' } | { error: 'unauthorized' } | { error: 'forbidden' } | { error: 'unsupported_media_type' } | { error: 'internal' }
  | { error: 'not_in_plan' } | { error: 'already_answered' } | { error: 'another_word'; wordId: number }


export interface TodayItem { position: number; meaningId: number; wordId: number; kind: PlanItemKind; mode: CardMode; answered: boolean; previousPromptKind?: PromptKind | null }
export interface TodayResponse {
  date: LocalDate
  items: TodayItem[] | null            // null = no plan stored for this date yet
  preview: { reviews: number; learning: number }   // what Start would include now (dry run)
  streak: number
  completed: boolean                   // a daily_completions row exists for date
}
export interface AnswerInput { id: string; date: LocalDate; meaningId: number; mode: CardMode; rawAnswer?: string; chosenWordId?: number; usedHint: boolean; promptKind?: PromptKind }
export interface AnswerResponse { result: AnswerResult; counted: boolean; transition: Transition; meaning: Meaning; planComplete: boolean }
export interface SummaryResponse {
  date: LocalDate
  counts: { correct: number; hinted: number; wrong: number; almost: number }
  transitions: Array<{ meaningId: number; wordText: string; transition: Exclude<Transition, null> }>
  streak: number
}
