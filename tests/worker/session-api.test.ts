import { env } from 'cloudflare:workers'
import { createApp } from '../../src/worker/app'
import type { Env } from '../../src/worker/env'
import { makeKeys, sign } from './helpers'

const URL_ = 'https://gloss.example.workers.dev'
const NOW = '2026-10-17T10:00:00.000Z'
const testEnv = env as unknown as Env

async function setup() {
  const { privateKey, jwks } = await makeKeys()
  const token = await sign(privateKey)
  const app = createApp({ jwks, now: () => NOW })
  const base: Record<string, string> = { 'Cf-Access-Jwt-Assertion': token, 'X-Local-Date': '2026-10-17' }
  async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = base) {
    const res = await app.request(
      `${URL_}${path}`,
      {
        method,
        headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      testEnv,
    )
    expect(res.headers.get('content-type')).toContain('application/json')
    return { status: res.status, body: (await res.json()) as any }
  }
  /** Creates one single-meaning word per text, returning the created words. */
  async function seed(...texts: string[]) {
    const out: any[] = []
    for (const text of texts) {
      const r = await call('POST', '/api/words', {
        text,
        meanings: [{ partOfSpeech: null, description: `meaning of ${text}`, examples: [], alsoAccept: [] }],
      })
      expect(r.status).toBe(201)
      out.push(r.body.word)
    }
    return out
  }
  async function meaning(id: number) {
    const r = await call('GET', '/api/bootstrap')
    return r.body.words.flatMap((w: any) => w.meanings).find((x: any) => x.id === id)
  }
  return { call, seed, meaning, headers: base }
}

const write = (meaningId: number, rawAnswer: string, extra: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(),
  date: '2026-10-17',
  meaningId,
  mode: 'write',
  rawAnswer,
  usedHint: false,
  ...extra,
})
const choose = (meaningId: number, chosenWordId: number, extra: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(),
  date: '2026-10-17',
  meaningId,
  mode: 'choose',
  chosenWordId,
  usedHint: false,
  ...extra,
})

describe('session api', () => {
  it('today before start', async () => {
    const { call, seed } = await setup()
    await seed('Apple', 'Table')
    const r = await call('GET', '/api/today')
    expect(r.status).toBe(200)
    expect(r.body).toEqual({
      date: '2026-10-17',
      items: null,
      preview: { reviews: 0, learning: 2 },
      streak: 0,
      completed: false,
    })
  })

  it('start builds intro items and promotes meanings', async () => {
    const { call, seed, meaning } = await setup()
    const words = await seed('Apple', 'Table')
    const r = await call('POST', '/api/today/start')
    expect(r.status).toBe(200)
    expect(r.body.items).toHaveLength(2)
    for (const it of r.body.items) {
      expect(it.kind).toBe('intro')
      expect(it.mode).toBe('write')
      expect(it.answered).toBe(false)
    }
    for (const w of words) {
      const m = await meaning(w.meanings[0].id)
      expect(m.progress).toMatchObject({
        stage: 'learning',
        level: 1,
        enteredLearningDate: '2026-10-17',
        lastAskedDate: '2026-10-17',
        learnNextAt: null,
      })
    }
    const again = await call('POST', '/api/today/start')
    expect(again.body.items).toEqual(r.body.items)
  })

  it('start with 5 words uses choose mode', async () => {
    const { call, seed } = await setup()
    await seed('Apple', 'Table', 'Chair', 'House', 'River')
    const r = await call('POST', '/api/today/start')
    expect(r.body.items).toHaveLength(5)
    expect(r.body.items.every((it: any) => it.mode === 'choose')).toBe(true)
  })

  it('start with nothing to do', async () => {
    const { call } = await setup()
    const r = await call('POST', '/api/today/start')
    expect(r.status).toBe(200)
    expect(r.body.items).toBeNull()
    expect(r.body.completed).toBe(true)
    expect(r.body.streak).toBe(1)
  })

  it('answer write correct', async () => {
    const { call, seed } = await setup()
    const [apple] = await seed('Apple', 'Table')
    await call('POST', '/api/today/start')
    const r = await call('POST', '/api/answers', write(apple.meanings[0].id, 'apple'))
    expect(r.status).toBe(200)
    expect(r.body.result).toBe('correct')
    expect(r.body.counted).toBe(true)
    expect(r.body.meaning.progress.levelCorrect).toBe(1)
    const today = await call('GET', '/api/today')
    expect(today.body.items.find((it: any) => it.meaningId === apple.meanings[0].id).answered).toBe(true)
  })

  it('answer write almost', async () => {
    const { call, seed } = await setup()
    const [apple] = await seed('Apple', 'Table')
    await call('POST', '/api/today/start')
    const r = await call('POST', '/api/answers', write(apple.meanings[0].id, 'appl'))
    expect(r.status).toBe(200)
    expect(r.body.result).toBe('almost')
    expect(r.body.counted).toBe(false)
  })

  it('answer another word', async () => {
    const { call, seed } = await setup()
    const [apple, table] = await seed('Apple', 'Table')
    await call('POST', '/api/today/start')
    const r = await call('POST', '/api/answers', write(apple.meanings[0].id, 'table'))
    expect(r.status).toBe(409)
    expect(r.body).toEqual({ error: 'another_word', wordId: table.id })
    const today = await call('GET', '/api/today')
    expect(today.body.items.find((it: any) => it.meaningId === apple.meanings[0].id).answered).toBe(false)
  })

  it('answer choose wrong', async () => {
    const { call, seed } = await setup()
    const [apple, table] = await seed('Apple', 'Table', 'Chair', 'House', 'River')
    await call('POST', '/api/today/start')
    const r = await call('POST', '/api/answers', choose(apple.meanings[0].id, table.id))
    expect(r.status).toBe(200)
    expect(r.body.result).toBe('wrong')
    expect(r.body.counted).toBe(true)
    expect(r.body.meaning.progress.levelCorrect).toBe(0)
  })

  it('same id twice', async () => {
    const { call, seed } = await setup()
    const [apple] = await seed('Apple', 'Table')
    await call('POST', '/api/today/start')
    const body = write(apple.meanings[0].id, 'apple')
    const a = await call('POST', '/api/answers', body)
    const b = await call('POST', '/api/answers', body)
    expect(b.status).toBe(200)
    expect(b.body).toEqual(a.body)
    const row = await testEnv.DB.prepare('SELECT COUNT(*) AS n FROM answers').first<{ n: number }>()
    expect(row!.n).toBe(1)
  })

  it('different id, same item', async () => {
    const { call, seed } = await setup()
    const [apple] = await seed('Apple', 'Table')
    await call('POST', '/api/today/start')
    await call('POST', '/api/answers', write(apple.meanings[0].id, 'apple'))
    const r = await call('POST', '/api/answers', write(apple.meanings[0].id, 'apple'))
    expect(r.status).toBe(409)
    expect(r.body).toEqual({ error: 'already_answered' })
  })

  it('not in plan', async () => {
    const { call, seed } = await setup()
    await seed('Apple', 'Table')
    await call('POST', '/api/today/start')
    const [late] = await seed('Chair')
    const r = await call('POST', '/api/answers', write(late.meanings[0].id, 'chair'))
    expect(r.status).toBe(409)
    expect(r.body).toEqual({ error: 'not_in_plan' })
  })

  it('date pinning', async () => {
    const { call, seed, headers } = await setup()
    const [apple, table] = await seed('Apple', 'Table')
    await call('POST', '/api/today/start')
    const ok = await call('POST', '/api/answers', write(apple.meanings[0].id, 'apple'), {
      ...headers,
      'X-Local-Date': '2026-10-18',
    })
    expect(ok.status).toBe(200)
    expect(ok.body.result).toBe('correct')
    const bad = await call('POST', '/api/answers', write(table.meanings[0].id, 'table', { date: '2026-10-15' }))
    expect(bad.status).toBe(400)
    expect(bad.body).toEqual({ error: 'validation', issues: ['date must be today or yesterday'] })
  })

  it('mode rule: choose item accepts write', async () => {
    const { call, seed } = await setup()
    const [apple] = await seed('Apple', 'Table', 'Chair', 'House', 'River')
    await call('POST', '/api/today/start')
    const r = await call('POST', '/api/answers', write(apple.meanings[0].id, 'apple'))
    expect(r.status).toBe(200)
    expect(r.body.result).toBe('correct')
  })

  it('mode rule: write item rejects choose', async () => {
    const { call, seed } = await setup()
    const [apple] = await seed('Apple', 'Table')
    await call('POST', '/api/today/start')
    const r = await call('POST', '/api/answers', choose(apple.meanings[0].id, apple.id))
    expect(r.status).toBe(400)
    expect(r.body.error).toBe('validation')
  })

  it('completion', async () => {
    const { call, seed } = await setup()
    const [apple, table] = await seed('Apple', 'Table')
    await call('POST', '/api/today/start')
    const first = await call('POST', '/api/answers', write(apple.meanings[0].id, 'apple'))
    expect(first.body.planComplete).toBe(false)
    const last = await call('POST', '/api/answers', write(table.meanings[0].id, 'table'))
    expect(last.body.planComplete).toBe(true)
    const today = await call('GET', '/api/today')
    expect(today.body.completed).toBe(true)
    expect(today.body.streak).toBe(1)
  })

  it('delete mid-session completes', async () => {
    const { call, seed } = await setup()
    const [apple, table] = await seed('Apple', 'Table')
    const start = await call('POST', '/api/today/start')
    expect(start.body.items).toHaveLength(2)
    await call('POST', '/api/answers', write(apple.meanings[0].id, 'apple'))
    const d = await call('DELETE', `/api/meanings/${table.meanings[0].id}`)
    expect(d.status).toBe(200)
    expect(d.body.deletedWordId).toBe(table.id)
    const today = await call('GET', '/api/today')
    expect(today.body.completed).toBe(true)
  })

  it('summary', async () => {
    const { call, seed } = await setup()
    const [apple, table] = await seed('Apple', 'Table')
    await testEnv.DB.prepare(
      `UPDATE meanings SET stage = 'learning', level = 2, level_correct = 1, last_counted_date = '2026-10-16',
         first_studied_date = '2026-10-10', entered_learning_date = '2026-10-10' WHERE id = ?`,
    )
      .bind(apple.meanings[0].id)
      .run()
    await call('POST', '/api/today/start')
    const a = await call('POST', '/api/answers', write(apple.meanings[0].id, 'apple'))
    expect(a.body.transition).toBe('graduated')
    await call('POST', '/api/answers', write(table.meanings[0].id, 'nope'))
    const r = await call('GET', '/api/today/summary')
    expect(r.status).toBe(200)
    expect(r.body).toEqual({
      date: '2026-10-17',
      counts: { correct: 1, wrong: 1, almost: 0 },
      transitions: [{ meaningId: apple.meanings[0].id, wordText: 'Apple', transition: 'graduated' }],
      streak: 1,
    })
  })
})
