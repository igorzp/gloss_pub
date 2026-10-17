import type { AnswerResult, LocalDate, Progress } from '../types'
import { KNOWN_INTERVAL, LEVEL_TARGET, REVIEW_INTERVALS } from './constants'
import { addDays } from './dates'

/** What an answer moved the meaning to, if anything; for feedback and the session summary. */
export type Transition = 'level-up' | 'graduated' | 'step-up' | 'known' | 'back-to-learning' | null

/** New → Learning L1, entered today, and out of the Learn-next queue. Everything else is left as it was. */
export function promoteToLearning(p: Progress, today: LocalDate): Progress {
  if (p.stage !== 'new') throw new Error(`promoteToLearning: stage is "${p.stage}", expected "new"`)
  return { ...p, stage: 'learning', level: 1, levelCorrect: 0, learnNextAt: null, enteredLearningDate: today }
}

function assertConsistent(p: Progress): void {
  if (p.stage === 'new') throw new Error('applyAnswer: cannot answer a meaning in stage "new"')
  if (p.stage === 'learning' && p.level !== 1 && p.level !== 2) {
    throw new Error(`applyAnswer: learning meaning has invalid level ${String(p.level)}`)
  }
  if (
    p.stage === 'review' &&
    (p.reviewStep === null ||
      !Number.isInteger(p.reviewStep) ||
      p.reviewStep < 0 ||
      p.reviewStep >= REVIEW_INTERVALS.length)
  ) {
    throw new Error(`applyAnswer: review meaning has invalid reviewStep ${String(p.reviewStep)}`)
  }
}

export function applyAnswer(
  p: Progress,
  a: { result: AnswerResult; usedHint: boolean },
  today: LocalDate,
): { progress: Progress; counted: boolean; transition: Transition } {
  assertConsistent(p)

  const next: Progress = { ...p }
  next.firstStudiedDate ??= today
  let transition: Transition = null

  const effective = a.result === 'correct' && !a.usedHint
  const countable = effective && (p.lastCountedDate === null || today > p.lastCountedDate)
  const isWrong = a.result === 'wrong'

  if (effective) next.correctCount += 1
  if (isWrong) next.wrongCount += 1
  if (countable) next.lastCountedDate = today

  if (isWrong) {
    if (p.stage === 'learning') {
      next.levelCorrect = 0
    } else {
      next.stage = 'learning'
      next.level = 2
      next.levelCorrect = 0
      next.reviewStep = null
      next.dueDate = null
      next.enteredLearningDate = today
      transition = 'back-to-learning'
    }
  } else if (p.stage === 'learning') {
    if (countable) {
      next.levelCorrect += 1
      if (next.levelCorrect >= LEVEL_TARGET) {
        if (p.level === 1) {
          next.level = 2
          next.levelCorrect = 0
          transition = 'level-up'
        } else {
          next.stage = 'review'
          next.reviewStep = 0
          next.dueDate = addDays(today, REVIEW_INTERVALS[0])
          next.level = null
          next.levelCorrect = 0
          next.graduatedDate = today
          transition = 'graduated'
        }
      }
    }
  } else if (countable) {
    if (p.stage === 'known') {
      next.dueDate = addDays(today, KNOWN_INTERVAL)
    } else if (p.reviewStep! >= REVIEW_INTERVALS.length - 1) {
      next.stage = 'known'
      next.reviewStep = null
      next.dueDate = addDays(today, KNOWN_INTERVAL)
      transition = 'known'
    } else {
      const step = p.reviewStep! + 1
      next.reviewStep = step
      next.dueDate = addDays(today, REVIEW_INTERVALS[step])
      transition = 'step-up'
    }
  } else if (!effective) {
    // almost, or correct with hint, in review/known
    next.dueDate = addDays(today, 1)
  }

  return { progress: next, counted: countable || isWrong, transition }
}
