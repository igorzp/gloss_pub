import type { Context } from 'hono'
import { z } from 'zod'
import type { AnswerInput } from '../shared/api'
import { isLocalDate } from '../shared/rules/dates'

const str = (max: number) => z.string().trim().min(1).max(max)

export const meaningInputSchema = z.object({
  partOfSpeech: z.enum(['noun', 'verb', 'adjective', 'adverb', 'phrase', 'other']).nullable(),
  description: str(2000),
  examples: z.array(str(500).refine((v) => !/[\r\n]/.test(v), 'must not contain a newline')).max(20),
  alsoAccept: z.array(str(100).refine((v) => !v.includes(','), 'must not contain a comma')).max(20),
})

export const wordInputSchema = z.object({
  text: str(100),
  meanings: z.array(meaningInputSchema).min(1).max(20),
})

export const checkWordsSchema = z.object({ words: z.array(str(100)).min(1).max(200) })

export const batchWordsSchema = z.object({ words: z.array(wordInputSchema).min(1).max(50) })

export const renameSchema = z.object({ text: str(100) })

export const addMeaningsSchema = z.object({
  meanings: z.array(meaningInputSchema).min(1).max(20),
})

export const settingsSchema = z.object({
  dailyLearning: z.number().int().min(1).max(50),
  queueSize: z.number().int().min(1).max(100),
  shuffleSession: z.boolean(),
  varyPrompt: z.boolean(),
})

const answerBase = {
  promptKind: z.enum(['description', 'example', 'translation']).optional(),
  id: z.uuid(),
  date: z.string().refine(isLocalDate, 'must be a YYYY-MM-DD date'),
  meaningId: z.number().int().positive(),
  usedHint: z.boolean(),
}

export const answerInputSchema: z.ZodType<AnswerInput> = z.discriminatedUnion('mode', [
  z.object({ ...answerBase, mode: z.literal('write'), rawAnswer: z.string().max(200) }),
  z.object({ ...answerBase, mode: z.literal('choose'), chosenWordId: z.number().int().positive() }),
])

export type ParseResult<T> = { ok: true; value: T } | { ok: false; issues: string[] }

export async function parseBody<T>(c: Context, schema: z.ZodType<T>): Promise<ParseResult<T>> {
  let raw: unknown
  try {
    raw = await c.req.json()
  } catch {
    return { ok: false, issues: ['body must be JSON'] }
  }
  const parsed = schema.safeParse(raw)
  if (parsed.success) return { ok: true, value: parsed.data }
  return {
    ok: false,
    issues: parsed.error.issues.map((i) => `${i.path.join('.') || '(body)'}: ${i.message}`),
  }
}
