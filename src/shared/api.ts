import type { PartOfSpeech, Settings, Word } from './types'

export interface MeaningInput {
  partOfSpeech: PartOfSpeech | null
  description: string
  examples: string[]
  alsoAccept: string[]
}
export interface WordInput { text: string; meanings: MeaningInput[] }
export interface BootstrapResponse { words: Word[]; settings: Settings }
export interface WordResponse { word: Word }
export interface DeleteWordResponse { deletedWordId: number }
export interface DeleteMeaningResponse { word: Word | null; deletedWordId: number | null }
export type ApiErrorBody =
  | { error: 'validation'; issues: string[] } | { error: 'bad_local_date' } | { error: 'not_found' }
  | { error: 'duplicate_word'; word: Word } | { error: 'not_new' } | { error: 'unauthorized' } | { error: 'forbidden' } | { error: 'unsupported_media_type' } | { error: 'internal' }
