import type { Context } from 'hono'
import { z } from 'zod'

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

export const renameSchema = z.object({ text: str(100) })

export const addMeaningsSchema = z.object({
  meanings: z.array(meaningInputSchema).min(1).max(20),
})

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
