import { env } from 'cloudflare:workers'
import type { Env } from '../../src/worker/env'

const db = (env as unknown as Env).DB
const NOW = '2026-01-01T00:00:00Z'

describe('D1 schema', () => {
  it('settings row is seeded', async () => {
    const row = await db
      .prepare('SELECT daily_learning, queue_size FROM settings WHERE id = 1')
      .first()
    expect(row).toEqual({ daily_learning: 10, queue_size: 15 })
  })

  it('settings row defaults both variety switches on', async () => {
    const row = await db.prepare('SELECT shuffle_session, vary_prompt FROM settings WHERE id = 1').first()
    expect(row).toEqual({ shuffle_session: 1, vary_prompt: 1 })
  })

  it('deleting a word cascades', async () => {
    const date = '2026-01-01'
    await db.prepare('INSERT INTO words (id, text, text_norm, created_at) VALUES (1, ?, ?, ?)').bind('cascade', 'cascade', NOW).run()
    await db.prepare("INSERT INTO meanings (id, word_id, position, description, created_at) VALUES (1, 1, 1, 'd', ?)").bind(NOW).run()
    await db
      .prepare("INSERT INTO answers (id, meaning_id, local_date, mode, raw_answer, result, used_hint, counted, created_at) VALUES ('a1', 1, ?, 'choose', 'x', 'correct', 0, 1, ?)")
      .bind(date, NOW)
      .run()
    await db.prepare("INSERT INTO daily_plans (local_date, position, meaning_id, kind, mode) VALUES (?, 1, 1, 'review', 'choose')").bind(date).run()
    await db.prepare('INSERT INTO daily_completions (local_date, completed_at) VALUES (?, ?)').bind(date, NOW).run()

    await db.prepare('DELETE FROM words WHERE id = 1').run()

    for (const table of ['meanings', 'answers', 'daily_plans']) {
      const row = await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>()
      expect(row?.n, table).toBe(0)
    }
  })

  it('text_norm is unique', async () => {
    const insert = () =>
      db.prepare('INSERT INTO words (text, text_norm, created_at) VALUES (?, ?, ?)').bind('bank', 'bank', NOW).run()
    await insert()
    await expect(insert()).rejects.toThrow()
  })
})
