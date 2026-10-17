import type { Context } from 'hono'
import type { ServiceError } from './services/words'

export function parseId(s: string): number | null {
  if (!/^[1-9]\d*$/.test(s)) return null
  const n = Number(s)
  return Number.isSafeInteger(n) ? n : null
}

export function errorResponse(c: Context, e: ServiceError) {
  switch (e.error) {
    case 'not_found':
      return c.json({ error: 'not_found' }, 404)
    case 'not_new':
      return c.json({ error: 'not_new' }, 409)
    case 'duplicate_word':
      return c.json({ error: 'duplicate_word', word: e.word }, 409)
    case 'not_in_plan':
      return c.json({ error: 'not_in_plan' }, 409)
    case 'already_answered':
      return c.json({ error: 'already_answered' }, 409)
    case 'another_word':
      return c.json({ error: 'another_word', wordId: e.wordId }, 409)
    case 'bad_date':
      return c.json({ error: 'validation', issues: ['date must be today or yesterday'] }, 400)
    case 'bad_mode':
      return c.json({ error: 'validation', issues: ['mode: this item must be answered in write mode'] }, 400)
  }
}
