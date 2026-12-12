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
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      },
      testEnv,
    )
    expect(res.headers.get('content-type')).toContain('application/json')
    return { status: res.status, body: (await res.json()) as any }
  }
  return { call, base }
}

const m = (description: string, extra: Record<string, unknown> = {}) => ({
  partOfSpeech: null,
  description,
  examples: [],
  alsoAccept: [],
  ...extra,
})
const bank = { text: 'Bank', meanings: [m('a financial institution'), m('side of a river')] }

describe('words api', () => {
  it('bootstrap on empty db', async () => {
    const { call } = await setup()
    const r = await call('GET', '/api/bootstrap')
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ words: [], settings: { dailyLearning: 10, queueSize: 15, shuffleSession: true, varyPrompt: true } })
  })

  it('create word', async () => {
    const { call } = await setup()
    const r = await call('POST', '/api/words', bank)
    expect(r.status).toBe(201)
    expect(r.body.word.text).toBe('Bank')
    expect(r.body.word.meanings.map((x: any) => x.position)).toEqual([1, 2])
    expect(r.body.word.createdAt).toBe(NOW)
  })

  it('duplicate on create', async () => {
    const { call } = await setup()
    const first = await call('POST', '/api/words', bank)
    const r = await call('POST', '/api/words', { ...bank, text: '  bank ' })
    expect(r.status).toBe(409)
    expect(r.body.error).toBe('duplicate_word')
    expect(r.body.word.id).toBe(first.body.word.id)
  })

  it('duplicate NFC', async () => {
    const { call } = await setup()
    await call('POST', '/api/words', { text: 'café', meanings: [m('x')] })
    const r = await call('POST', '/api/words', { text: 'café', meanings: [m('x')] })
    expect(r.status).toBe(409)
  })

  it('rename to an existing word', async () => {
    const { call } = await setup()
    await call('POST', '/api/words', bank)
    const other = await call('POST', '/api/words', { text: 'Run', meanings: [m('move fast')] })
    const r = await call('PATCH', `/api/words/${other.body.word.id}`, { text: 'bank' })
    expect(r.status).toBe(409)
    expect(r.body.error).toBe('duplicate_word')
  })

  it('rename to an existing word via whitespace and NFC', async () => {
    const { call } = await setup()
    await call('POST', '/api/words', { text: 'café', meanings: [m('x')] })
    const other = await call('POST', '/api/words', { text: 'Run', meanings: [m('move fast')] })
    const a = await call('PATCH', `/api/words/${other.body.word.id}`, { text: '  café  ' })
    expect(a.status).toBe(409)
    expect(a.body.error).toBe('duplicate_word')
    const b = await call('PATCH', `/api/words/${other.body.word.id}`, { text: 'caf\u00e9' })
    expect(b.status).toBe(409)
    const c = await call('PATCH', `/api/words/${other.body.word.id}`, { text: 'cafe\u0301' })
    expect(c.status).toBe(409)
  })

  it('rename to the same norm with different case', async () => {
    const { call } = await setup()
    const w = await call('POST', '/api/words', bank)
    const r = await call('PATCH', `/api/words/${w.body.word.id}`, { text: 'BANK' })
    expect(r.status).toBe(200)
    expect(r.body.word.text).toBe('BANK')
  })

  it('add meanings to an existing word', async () => {
    const { call } = await setup()
    const w = await call('POST', '/api/words', bank)
    const r = await call('POST', `/api/words/${w.body.word.id}/meanings`, { meanings: [m('c'), m('d')] })
    expect(r.status).toBe(201)
    expect(r.body.word.meanings.map((x: any) => x.position)).toEqual([1, 2, 3, 4])
    expect(r.body.word.meanings.slice(2).map((x: any) => x.description)).toEqual(['c', 'd'])
  })

  it('update meaning keeps progress', async () => {
    const { call } = await setup()
    const w = await call('POST', '/api/words', bank)
    const mid = w.body.word.meanings[0].id
    await testEnv.DB.prepare(
      "UPDATE meanings SET stage = 'review', review_step = 2, due_date = '2026-11-01', correct_count = 5 WHERE id = ?",
    )
      .bind(mid)
      .run()
    const r = await call('PATCH', `/api/meanings/${mid}`, m('new description'))
    expect(r.status).toBe(200)
    const meaning = r.body.word.meanings.find((x: any) => x.id === mid)
    expect(meaning.description).toBe('new description')
    expect(meaning.progress).toMatchObject({ stage: 'review', reviewStep: 2, dueDate: '2026-11-01', correctCount: 5 })
  })

  it('delete middle meaning renumbers', async () => {
    const { call } = await setup()
    const w = await call('POST', '/api/words', { text: 'Bank', meanings: [m('a'), m('b'), m('c')] })
    const r = await call('DELETE', `/api/meanings/${w.body.word.meanings[1].id}`)
    expect(r.status).toBe(200)
    expect(r.body.word.meanings.map((x: any) => x.position)).toEqual([1, 2])
    expect(r.body.word.meanings.map((x: any) => x.description)).toEqual(['a', 'c'])
    expect(r.body.deletedWordId).toBeNull()
  })

  it('delete last meaning deletes word', async () => {
    const { call } = await setup()
    const w = await call('POST', '/api/words', { text: 'Solo', meanings: [m('a')] })
    const r = await call('DELETE', `/api/meanings/${w.body.word.meanings[0].id}`)
    expect(r.body).toEqual({ word: null, deletedWordId: w.body.word.id })
    const b = await call('GET', '/api/bootstrap')
    expect(b.body.words).toEqual([])
  })

  it('delete word', async () => {
    const { call } = await setup()
    const w = await call('POST', '/api/words', bank)
    const r = await call('DELETE', `/api/words/${w.body.word.id}`)
    expect(r.body).toEqual({ deletedWordId: w.body.word.id })
    const row = await testEnv.DB.prepare('SELECT COUNT(*) AS n FROM meanings').first<{ n: number }>()
    expect(row!.n).toBe(0)
  })

  it('delete word cascades to answers and daily_plans', async () => {
    const { call } = await setup()
    const w = await call('POST', '/api/words', bank)
    const mid = w.body.word.meanings[0].id
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO answers (id, meaning_id, local_date, mode, raw_answer, result, used_hint, counted, created_at) VALUES ('a1', ?, '2026-10-17', 'write', 'x', 'correct', 0, 1, ?)",
      ).bind(mid, NOW),
      testEnv.DB.prepare(
        "INSERT INTO daily_plans (local_date, position, meaning_id, kind, mode) VALUES ('2026-10-17', 1, ?, 'review', 'choose')",
      ).bind(mid),
    ])
    await call('DELETE', `/api/words/${w.body.word.id}`)
    for (const t of ['answers', 'daily_plans', 'meanings']) {
      const row = await testEnv.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>()
      expect(row!.n, t).toBe(0)
    }
  })

  it('learn next on a new meaning', async () => {
    const { call } = await setup()
    const w = await call('POST', '/api/words', bank)
    const r = await call('POST', `/api/meanings/${w.body.word.meanings[0].id}/learn-next`)
    expect(r.status).toBe(200)
    expect(r.body.word.meanings[0].progress.learnNextAt).toBe(NOW)
  })

  it('learn next on a learning meaning', async () => {
    const { call } = await setup()
    const w = await call('POST', '/api/words', bank)
    const id = w.body.word.meanings[0].id
    await testEnv.DB.prepare("UPDATE meanings SET stage = 'learning', level = 1 WHERE id = ?").bind(id).run()
    const r = await call('POST', `/api/meanings/${id}/learn-next`)
    expect(r.status).toBe(409)
    expect(r.body).toEqual({ error: 'not_new' })
  })

  it('validation', async () => {
    const { call } = await setup()
    for (const body of [
      { text: 'A', meanings: [m('')] },
      { text: 'A', meanings: [] },
      { text: 'A', meanings: [m('x', { partOfSpeech: 'bogus' })] },
    ]) {
      const r = await call('POST', '/api/words', body)
      expect(r.status).toBe(400)
      expect(r.body.error).toBe('validation')
      expect(r.body.issues.length).toBeGreaterThan(0)
    }
    const r = await call('POST', '/api/words', 'not json')
    expect(r.status).toBe(400)
    expect(r.body).toEqual({ error: 'validation', issues: ['body must be JSON'] })
  })

  it('ids', async () => {
    const { call } = await setup()
    const a = await call('PATCH', '/api/words/abc', { text: 'x' })
    expect(a.status).toBe(404)
    expect(a.body).toEqual({ error: 'not_found' })
    const b = await call('DELETE', '/api/meanings/999')
    expect(b.status).toBe(404)
  })

  it('local date', async () => {
    const { call, base } = await setup()
    const { 'X-Local-Date': _, ...noDate } = base
    const a = await call('GET', '/api/bootstrap', undefined, noDate)
    expect(a.status).toBe(400)
    expect(a.body).toEqual({ error: 'bad_local_date' })
    const b = await call('GET', '/api/bootstrap', undefined, { ...base, 'X-Local-Date': '2026-13-01' })
    expect(b.status).toBe(400)
    const c = await call('GET', '/api/health', undefined, noDate)
    expect(c.status).toBe(200)
  })

  it('rejects newline in examples and comma in alsoAccept', async () => {
    const { call } = await setup()
    const a = await call('POST', '/api/words', { text: 'A', meanings: [m('x', { examples: ['one\ntwo'] })] })
    expect(a.status).toBe(400)
    expect(a.body.issues.join(' ')).toMatch(/newline/)
    const b = await call('POST', '/api/words', { text: 'A', meanings: [m('x', { alsoAccept: ['a, b'] })] })
    expect(b.status).toBe(400)
    expect(b.body.issues.join(' ')).toMatch(/comma/)
  })

  describe('csrf hardening', () => {
    it('rejects cross-site requests with 403', async () => {
      const { call, base } = await setup()
      const r = await call('POST', '/api/words', bank, { ...base, 'Sec-Fetch-Site': 'cross-site' })
      expect(r.status).toBe(403)
      expect(r.body).toEqual({ error: 'forbidden' })
      const g = await call('GET', '/api/bootstrap', undefined, { ...base, 'Sec-Fetch-Site': 'same-site' })
      expect(g.status).toBe(403)
    })

    it('rejects non-JSON POST/PATCH bodies with 415', async () => {
      const { call, base } = await setup()
      const r = await call('POST', '/api/words', 'x', { ...base, 'Content-Type': 'text/plain' })
      expect(r.status).toBe(415)
      expect(r.body).toEqual({ error: 'unsupported_media_type' })
    })

    it('accepts same-origin JSON and header-less requests', async () => {
      const { call, base } = await setup()
      const a = await call('POST', '/api/words', bank, { ...base, 'Sec-Fetch-Site': 'same-origin' })
      expect(a.status).toBe(201)
      const b = await call('GET', '/api/bootstrap', undefined, { ...base, 'Sec-Fetch-Site': 'none' })
      expect(b.status).toBe(200)
      const c = await call('POST', `/api/meanings/${a.body.word.meanings[0].id}/learn-next`)
      expect(c.status).toBe(200)
    })
  })

  it('returns JSON 500 internal when something throws', async () => {
    const { privateKey, jwks } = await makeKeys()
    const app = createApp({ jwks, now: () => NOW })
    const broken = {
      ...testEnv,
      DB: {
        prepare() {
          throw new Error('boom')
        },
        batch() {
          throw new Error('boom')
        },
      },
    }
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request(
      `${URL_}/api/bootstrap`,
      { headers: { 'Cf-Access-Jwt-Assertion': await sign(privateKey), 'X-Local-Date': '2026-10-17' } },
      broken,
    )
    expect(res.status).toBe(500)
    expect(res.headers.get('content-type')).toContain('application/json')
    expect(await res.json()).toEqual({ error: 'internal' })
    expect(err).toHaveBeenCalled()
    err.mockRestore()
  })
})
