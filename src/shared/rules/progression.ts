import type { AnswerResult, LocalDate, Progress } from '../types'
import { KNOWN_INTERVAL, LEVEL_TARGET, REVIEW_INTERVALS } from './constants'
import { addDays } from './dates'

export function applyAnswer(
  p: Progress,
  a: { result: AnswerResult; usedHint: boolean },
  today: LocalDate,
): { progress: Progress; counted: boolean } {
  if (p.stage === 'new') throw new Error('applyAnswer: cannot answer a meaning in stage "new"')

  const next: Progress = { ...p }
  next.firstStudiedDate ??= today

  const effective = a.result === 'correct' && !a.usedHint
  const countable = effective && p.lastCountedDate !== today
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
    }
  } else if (p.stage === 'learning') {
    if (countable) {
      next.levelCorrect += 1
      if (next.levelCorrect >= LEVEL_TARGET) {
        if (p.level === 1) {
          next.level = 2
          next.levelCorrect = 0
        } else {
          next.stage = 'review'
          next.reviewStep = 0
          next.dueDate = addDays(today, REVIEW_INTERVALS[0])
          next.level = null
          next.levelCorrect = 0
          next.graduatedDate = today
        }
      }
    }
  } else if (countable) {
    if (p.stage === 'known') {
      next.dueDate = addDays(today, KNOWN_INTERVAL)
    } else if ((p.reviewStep ?? 0) >= REVIEW_INTERVALS.length - 1) {
      next.stage = 'known'
      next.reviewStep = null
      next.dueDate = addDays(today, KNOWN_INTERVAL)
    } else {
      const step = (p.reviewStep ?? 0) + 1
      next.reviewStep = step
      next.dueDate = addDays(today, REVIEW_INTERVALS[step])
    }
  } else if (!effective && a.result !== 'wrong') {
    // almost, or correct with hint, in review/known
    next.dueDate = addDays(today, 1)
  }

  return { progress: next, counted: countable || isWrong }
}
