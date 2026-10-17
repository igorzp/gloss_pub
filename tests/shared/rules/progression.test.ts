import { describe, expect, it } from 'vitest'
import { applyAnswer, promoteToLearning } from '../../../src/shared/rules/progression'
import { addDays } from '../../../src/shared/rules/dates'
import { newProgress } from '../factories'

const today = '2026-10-17'
const correct = { result: 'correct', usedHint: false } as const
const wrong = { result: 'wrong', usedHint: false } as const
const almost = { result: 'almost', usedHint: false } as const
const hinted = { result: 'correct', usedHint: true } as const

const l1 = (o = {}) => newProgress({ stage: 'learning', level: 1, enteredLearningDate: '2026-10-01', ...o })
const l2 = (o = {}) => newProgress({ stage: 'learning', level: 2, enteredLearningDate: '2026-10-01', ...o })
const rev = (step: number, o = {}) =>
  newProgress({ stage: 'review', reviewStep: step, dueDate: today, ...o })
const known = (o = {}) => newProgress({ stage: 'known', dueDate: today, ...o })

describe('applyAnswer', () => {
  it('L1 correct increments levelCorrect', () => {
    const { progress, counted, transition } = applyAnswer(l1(), correct, today)
    expect(progress.levelCorrect).toBe(1)
    expect(progress.level).toBe(1)
    expect(progress.correctCount).toBe(1)
    expect(progress.lastCountedDate).toBe(today)
    expect(counted).toBe(true)
    expect(transition).toBeNull()
  })

  it('L1 second correct goes to level 2', () => {
    const { progress, transition } = applyAnswer(l1({ levelCorrect: 1 }), correct, today)
    expect(progress.level).toBe(2)
    expect(progress.levelCorrect).toBe(0)
    expect(transition).toBe('level-up')
  })

  it('L1 correct already counted today only bumps correctCount', () => {
    const { progress, counted, transition } = applyAnswer(
      l1({ levelCorrect: 1, lastCountedDate: today }),
      correct,
      today,
    )
    expect(progress.level).toBe(1)
    expect(progress.levelCorrect).toBe(1)
    expect(progress.correctCount).toBe(1)
    expect(counted).toBe(false)
    expect(transition).toBeNull()
  })

  it('a correct answer for a date before lastCountedDate is not counted and never moves it back', () => {
    const later = '2026-10-18'
    const l = applyAnswer(l1({ levelCorrect: 1, lastCountedDate: later }), correct, today)
    expect(l.counted).toBe(false)
    expect(l.transition).toBeNull()
    expect(l.progress.levelCorrect).toBe(1)
    expect(l.progress.level).toBe(1)
    expect(l.progress.lastCountedDate).toBe(later)
    const r = applyAnswer(rev(1, { lastCountedDate: later }), correct, today)
    expect(r.counted).toBe(false)
    expect(r.progress.reviewStep).toBe(1)
    expect(r.progress.dueDate).toBe(today)
    expect(r.progress.lastCountedDate).toBe(later)
  })

  it('L2 second correct graduates to review', () => {
    const { progress, counted, transition } = applyAnswer(l2({ levelCorrect: 1 }), correct, today)
    expect(progress.stage).toBe('review')
    expect(progress.reviewStep).toBe(0)
    expect(progress.dueDate).toBe('2026-10-18')
    expect(progress.level).toBeNull()
    expect(progress.levelCorrect).toBe(0)
    expect(progress.graduatedDate).toBe(today)
    expect(counted).toBe(true)
    expect(transition).toBe('graduated')
  })

  it('L2 wrong resets levelCorrect', () => {
    const { progress, counted, transition } = applyAnswer(l2({ levelCorrect: 1 }), wrong, today)
    expect(progress.level).toBe(2)
    expect(progress.levelCorrect).toBe(0)
    expect(progress.wrongCount).toBe(1)
    expect(counted).toBe(true)
    expect(transition).toBeNull()
  })

  it('L1 wrong resets levelCorrect', () => {
    const { progress, counted, transition } = applyAnswer(l1({ levelCorrect: 1 }), wrong, today)
    expect(progress.level).toBe(1)
    expect(progress.levelCorrect).toBe(0)
    expect(progress.wrongCount).toBe(1)
    expect(counted).toBe(true)
    expect(transition).toBeNull()
  })

  it('L1 correct with hint changes nothing', () => {
    const { progress, counted, transition } = applyAnswer(l1(), hinted, today)
    expect(progress.levelCorrect).toBe(0)
    expect(progress.correctCount).toBe(0)
    expect(progress.lastCountedDate).toBeNull()
    expect(counted).toBe(false)
    expect(transition).toBeNull()
  })

  it('L1 almost changes nothing', () => {
    const { progress, counted, transition } = applyAnswer(l1({ levelCorrect: 1 }), almost, today)
    expect(progress.levelCorrect).toBe(1)
    expect(progress.correctCount).toBe(0)
    expect(progress.wrongCount).toBe(0)
    expect(counted).toBe(false)
    expect(transition).toBeNull()
  })

  it('review step 0 correct -> step 1', () => {
    const { progress, transition } = applyAnswer(rev(0), correct, today)
    expect(progress.reviewStep).toBe(1)
    expect(progress.dueDate).toBe('2026-10-20')
    expect(transition).toBe('step-up')
  })

  it('review step 3 correct -> step 4', () => {
    const { progress, transition } = applyAnswer(rev(3), correct, today)
    expect(progress.reviewStep).toBe(4)
    expect(progress.dueDate).toBe('2026-11-16')
    expect(transition).toBe('step-up')
  })

  it('review step 4 correct -> known', () => {
    const { progress, transition } = applyAnswer(rev(4), correct, today)
    expect(progress.stage).toBe('known')
    expect(progress.reviewStep).toBeNull()
    expect(progress.dueDate).toBe('2027-01-15')
    expect(transition).toBe('known')
  })

  it('known correct -> due +90', () => {
    const { progress, counted, transition } = applyAnswer(known(), correct, today)
    expect(progress.stage).toBe('known')
    expect(progress.dueDate).toBe('2027-01-15')
    expect(counted).toBe(true)
    expect(transition).toBeNull()
  })

  it('review effective correct already counted today changes nothing but correctCount', () => {
    const p = rev(2, { lastCountedDate: today })
    const { progress, counted, transition } = applyAnswer(p, correct, today)
    expect(progress.reviewStep).toBe(2)
    expect(progress.dueDate).toBe(today)
    expect(progress.correctCount).toBe(1)
    expect(counted).toBe(false)
    expect(transition).toBeNull()
  })

  it('review almost -> due tomorrow, same step', () => {
    const { progress, counted, transition } = applyAnswer(rev(2), almost, today)
    expect(progress.reviewStep).toBe(2)
    expect(progress.dueDate).toBe('2026-10-18')
    expect(counted).toBe(false)
    expect(transition).toBeNull()
  })

  it('review correct with hint -> due tomorrow, same step', () => {
    const { progress, counted, transition } = applyAnswer(rev(2), hinted, today)
    expect(progress.stage).toBe('review')
    expect(progress.reviewStep).toBe(2)
    expect(progress.dueDate).toBe('2026-10-18')
    expect(progress.correctCount).toBe(0)
    expect(counted).toBe(false)
    expect(transition).toBeNull()
  })

  it('known correct with hint -> due tomorrow', () => {
    const { progress, counted, transition } = applyAnswer(known(), hinted, today)
    expect(progress.dueDate).toBe('2026-10-18')
    expect(progress.correctCount).toBe(0)
    expect(counted).toBe(false)
    expect(transition).toBeNull()
  })

  it('known almost -> due tomorrow', () => {
    const { progress, counted, transition } = applyAnswer(known(), almost, today)
    expect(progress.stage).toBe('known')
    expect(progress.dueDate).toBe('2026-10-18')
    expect(progress.correctCount).toBe(0)
    expect(progress.wrongCount).toBe(0)
    expect(counted).toBe(false)
    expect(transition).toBeNull()
  })

  it('review wrong -> learning L2', () => {
    const { progress, counted, transition } = applyAnswer(rev(2), wrong, today)
    expect(progress.stage).toBe('learning')
    expect(progress.level).toBe(2)
    expect(progress.levelCorrect).toBe(0)
    expect(progress.reviewStep).toBeNull()
    expect(progress.dueDate).toBeNull()
    expect(progress.enteredLearningDate).toBe(today)
    expect(progress.wrongCount).toBe(1)
    expect(counted).toBe(true)
    expect(transition).toBe('back-to-learning')
  })

  it('review step 4 wrong -> learning L2', () => {
    const { progress, counted, transition } = applyAnswer(rev(4), wrong, today)
    expect(progress.stage).toBe('learning')
    expect(progress.level).toBe(2)
    expect(progress.levelCorrect).toBe(0)
    expect(progress.reviewStep).toBeNull()
    expect(progress.dueDate).toBeNull()
    expect(progress.enteredLearningDate).toBe(today)
    expect(counted).toBe(true)
    expect(transition).toBe('back-to-learning')
  })

  it('known wrong -> learning', () => {
    const { progress, transition } = applyAnswer(known(), wrong, today)
    expect(progress.stage).toBe('learning')
    expect(progress.level).toBe(2)
    expect(transition).toBe('back-to-learning')
  })

  it('firstStudiedDate set on first answer and kept after', () => {
    const first = applyAnswer(l1(), almost, today).progress
    expect(first.firstStudiedDate).toBe(today)
    const later = applyAnswer(first, correct, '2026-10-20').progress
    expect(later.firstStudiedDate).toBe(today)
  })

  it('does not mutate input', () => {
    const p = l1()
    const copy = { ...p }
    applyAnswer(p, correct, today)
    expect(p).toEqual(copy)
  })

  it('throws for stage new', () => {
    expect(() => applyAnswer(newProgress(), correct, today)).toThrow()
  })

  it('throws for learning with level not 1 or 2', () => {
    expect(() => applyAnswer(l1({ level: null }), correct, today)).toThrow()
    expect(() => applyAnswer(l1({ level: 3 as unknown as 1 }), correct, today)).toThrow()
  })

  it('throws for review with reviewStep null or outside 0..4', () => {
    expect(() => applyAnswer(rev(0, { reviewStep: null }), correct, today)).toThrow()
    expect(() => applyAnswer(rev(-1), correct, today)).toThrow()
    expect(() => applyAnswer(rev(5), correct, today)).toThrow()
    expect(() => applyAnswer(rev(1.5), correct, today)).toThrow()
  })

  it('walk: reaches review on D+3, never advances twice in a day', () => {
    const D = '2026-10-17'
    let p = l1()
    p = applyAnswer(p, correct, D).progress
    expect(applyAnswer(p, correct, D).counted).toBe(false)
    p = applyAnswer(p, correct, D).progress // same-day repeat: no advance
    expect([p.level, p.levelCorrect]).toEqual([1, 1])
    p = applyAnswer(p, correct, addDays(D, 1)).progress
    expect([p.level, p.levelCorrect]).toEqual([2, 0])
    p = applyAnswer(p, correct, addDays(D, 2)).progress
    p = applyAnswer(p, correct, addDays(D, 2)).progress // same-day repeat
    expect([p.stage, p.level, p.levelCorrect]).toEqual(['learning', 2, 1])
    p = applyAnswer(p, correct, addDays(D, 3)).progress
    expect(p.stage).toBe('review')
    expect(p.graduatedDate).toBe(addDays(D, 3))
  })
})

describe('promoteToLearning', () => {
  it('sets learning L1 entered today and keeps everything else', () => {
    const p = newProgress({
      levelCorrect: 3,
      learnNextAt: '2026-10-10T00:00:00Z',
      correctCount: 2,
      wrongCount: 1,
    })
    expect(promoteToLearning(p, today)).toEqual({
      ...p,
      stage: 'learning',
      level: 1,
      levelCorrect: 0,
      learnNextAt: null,
      enteredLearningDate: today,
    })
  })

  it('clears learnNextAt', () => {
    const p = newProgress({ learnNextAt: '2026-10-17T08:00:00Z' })
    expect(promoteToLearning(p, today).learnNextAt).toBeNull()
  })

  it('does not mutate input', () => {
    const p = newProgress()
    promoteToLearning(p, today)
    expect(p.stage).toBe('new')
  })

  it('throws unless stage is new', () => {
    expect(() => promoteToLearning(newProgress({ stage: 'learning', level: 1 }), today)).toThrow()
    expect(() => promoteToLearning(newProgress({ stage: 'review', reviewStep: 0 }), today)).toThrow()
    expect(() => promoteToLearning(newProgress({ stage: 'known' }), today)).toThrow()
  })
})
