import { LEVEL_TARGET } from '../shared/rules/constants'
import type { AnswerResponse } from '../shared/api'

const TRANSITION_TEXT = {
  'level-up': 'Moved to Level 2',
  graduated: 'Graduated to Review',
  'back-to-learning': 'Back to Learning',
  'step-up': 'Review step up',
  known: 'Now Known',
} as const

/** The one-line progress note under a saved daily-session answer, or null when there is nothing honest to say. */
export function progressLine(r: Pick<AnswerResponse, 'result' | 'counted' | 'transition' | 'meaning'>): string | null {
  if (r.transition) return TRANSITION_TEXT[r.transition]
  const p = r.meaning.progress
  if (p.stage !== 'learning' || p.level === null) return null
  if (r.result !== 'wrong' && !r.counted) return null
  const n = LEVEL_TARGET - p.levelCorrect
  return `Level ${p.level} · ${n} more correct to ${p.level === 1 ? 'level 2' : 'graduate'}`
}
