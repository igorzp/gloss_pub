import type { LocalDate } from '../types'
import { addDays } from './dates'

/** Consecutive completed days ending today, or ending yesterday if today isn't completed yet. */
export function computeStreak(completedDates: LocalDate[], today: LocalDate): number {
  const done = new Set(completedDates)
  let day = done.has(today) ? today : addDays(today, -1)
  let streak = 0
  while (done.has(day)) {
    streak += 1
    day = addDays(day, -1)
  }
  return streak
}
