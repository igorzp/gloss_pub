import { parseAlsoAccept, parseExamples } from '../../shared/rules/fields'
import type { Meaning, PartOfSpeech, Progress, Stage, Word } from '../../shared/types'

export interface WordRow { id: number; text: string; text_norm: string; created_at: string }

export interface MeaningRow {
  id: number
  word_id: number
  position: number
  part_of_speech: string | null
  description: string
  examples: string
  also_accept: string
  created_at: string
  stage: string
  level: number | null
  level_correct: number
  review_step: number | null
  due_date: string | null
  last_counted_date: string | null
  learn_next_at: string | null
  entered_learning_date: string | null
  last_asked_date: string | null
  first_studied_date: string | null
  graduated_date: string | null
  correct_count: number
  wrong_count: number
}

export function serializeExamples(xs: string[]): string {
  return xs.join('\n')
}

export function serializeAlsoAccept(xs: string[]): string {
  return xs.join(', ')
}

export function rowToMeaning(row: MeaningRow): Meaning {
  return {
    id: row.id,
    wordId: row.word_id,
    position: row.position,
    partOfSpeech: row.part_of_speech as PartOfSpeech | null,
    description: row.description,
    examples: parseExamples(row.examples),
    alsoAccept: parseAlsoAccept(row.also_accept),
    createdAt: row.created_at,
    progress: {
      stage: row.stage as Stage,
      level: row.level as 1 | 2 | null,
      levelCorrect: row.level_correct,
      reviewStep: row.review_step,
      dueDate: row.due_date,
      lastCountedDate: row.last_counted_date,
      learnNextAt: row.learn_next_at,
      enteredLearningDate: row.entered_learning_date,
      lastAskedDate: row.last_asked_date,
      firstStudiedDate: row.first_studied_date,
      graduatedDate: row.graduated_date,
      correctCount: row.correct_count,
      wrongCount: row.wrong_count,
    },
  }
}

/** Progress as snake_case column values; the inverse of the progress part of rowToMeaning. */
export function progressToColumns(p: Progress) {
  return {
    stage: p.stage,
    level: p.level,
    level_correct: p.levelCorrect,
    review_step: p.reviewStep,
    due_date: p.dueDate,
    last_counted_date: p.lastCountedDate,
    learn_next_at: p.learnNextAt,
    entered_learning_date: p.enteredLearningDate,
    last_asked_date: p.lastAskedDate,
    first_studied_date: p.firstStudiedDate,
    graduated_date: p.graduatedDate,
    correct_count: p.correctCount,
    wrong_count: p.wrongCount,
  }
}

export function rowToWord(row: WordRow, meanings: Meaning[]): Word {
  return { id: row.id, text: row.text, createdAt: row.created_at, meanings }
}
