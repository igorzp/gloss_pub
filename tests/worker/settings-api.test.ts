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
  const headers: Record<string, string> = { 'Cf-Access-Jwt-Assertion': token, 'X-Local-Date': '2026-10-17' }
  async function call(method: string, path: string, body?: unknown, raw?: string, date?: string) {
    const hdrs = date ? { ...headers, 'X-Local-Date': date } : headers
    const res = await app.request(
      `${URL_}${path}`,
      {
        method,
        headers: body === undefined && raw === undefined ? hdrs : { 'Content-Type': 'application/json', ...hdrs },
        body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
      },
      testEnv,
    )
    expect(res.headers.get('content-type')).toContain('application/json')
    return { status: res.status, body: (await res.json()) as any }
  }
  return { call }
}

const DEFAULTS = { dailyLearning: 10, queueSize: 15, shuffleSession: true, varyPrompt: true }

describe('PUT /api/settings', () => {
  it('saves settings and bootstrap returns them', async () => {
    const { call } = await setup()
    const r = await call('PUT', '/api/settings', { dailyLearning: 5, queueSize: 8, shuffleSession: true, varyPrompt: true })
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ settings: { dailyLearning: 5, queueSize: 8, shuffleSession: true, varyPrompt: true } })
    const b = await call('GET', '/api/bootstrap')
    expect(b.body.settings).toEqual({ dailyLearning: 5, queueSize: 8, shuffleSession: true, varyPrompt: true })
  })

  it('bootstrap returns the variety switches, on by default', async () => {
    const { call } = await setup()
    expect((await call('GET', '/api/bootstrap')).body.settings).toEqual(DEFAULTS)
  })

  it('saves the variety switches', async () => {
    const { call } = await setup()
    const off = { ...DEFAULTS, shuffleSession: false, varyPrompt: false }
    expect((await call('PUT', '/api/settings', off)).body).toEqual({ settings: off })
    expect((await call('GET', '/api/bootstrap')).body.settings).toEqual(off)
    const mixed = { ...DEFAULTS, shuffleSession: false, varyPrompt: true }
    expect((await call('PUT', '/api/settings', mixed)).body).toEqual({ settings: mixed })
    expect((await call('PUT', '/api/settings', DEFAULTS)).body).toEqual({ settings: DEFAULTS })
  })

  it.each([
    [{ dailyLearning: 0, queueSize: 8, shuffleSession: true, varyPrompt: true }],
    [{ dailyLearning: -1, queueSize: 8, shuffleSession: true, varyPrompt: true }],
    [{ dailyLearning: 2.5, queueSize: 8, shuffleSession: true, varyPrompt: true }],
    [{ dailyLearning: 51, queueSize: 8, shuffleSession: true, varyPrompt: true }],
    [{ dailyLearning: 'abc', queueSize: 8, shuffleSession: true, varyPrompt: true }],
    [{ dailyLearning: 5, queueSize: 0, shuffleSession: true, varyPrompt: true }],
    [{ dailyLearning: 5, queueSize: 101, shuffleSession: true, varyPrompt: true }],
    [{ queueSize: 8, shuffleSession: true, varyPrompt: true }],
    [{ dailyLearning: 5, shuffleSession: true, varyPrompt: true }],
    [{ dailyLearning: 5, queueSize: 8, shuffleSession: true }],
    [{ dailyLearning: 5, queueSize: 8, varyPrompt: true }],
    [{ dailyLearning: 5, queueSize: 8, shuffleSession: 1, varyPrompt: true }],
    [{ dailyLearning: 5, queueSize: 8, shuffleSession: true, varyPrompt: 'true' }],
    [{ dailyLearning: 5, queueSize: 8, shuffleSession: null, varyPrompt: true }],
  ])('rejects %j', async (payload) => {
    const { call } = await setup()
    const r = await call('PUT', '/api/settings', payload)
    expect(r.status).toBe(400)
    expect(r.body.error).toBe('validation')
    expect((await call('GET', '/api/bootstrap')).body.settings).toEqual(DEFAULTS)
  })

  it('rejects a non-JSON body', async () => {
    const { call } = await setup()
    const r = await call('PUT', '/api/settings', undefined, 'not json')
    expect(r.status).toBe(400)
    expect(r.body.error).toBe('validation')
  })

  it('accepts the range boundaries', async () => {
    const { call } = await setup()
    expect((await call('PUT', '/api/settings', { dailyLearning: 1, queueSize: 1, shuffleSession: true, varyPrompt: true })).status).toBe(200)
    expect((await call('PUT', '/api/settings', { dailyLearning: 50, queueSize: 100, shuffleSession: true, varyPrompt: true })).status).toBe(200)
  })

  it('does not change a stored plan', async () => {
    const { call } = await setup()
    for (const text of ['a1', 'b2', 'c3', 'd4', 'e5']) {
      await call('POST', '/api/words', {
        text,
        meanings: [{ partOfSpeech: null, description: `meaning of ${text}`, examples: [], alsoAccept: [] }],
      })
    }
    const first = await call('POST', '/api/today/start')
    expect(first.body.items).toHaveLength(5)
    await call('PUT', '/api/settings', { dailyLearning: 1, queueSize: 1, shuffleSession: true, varyPrompt: true })
    const again = await call('POST', '/api/today/start')
    const get = await call('GET', '/api/today')
    expect(again.body.items).toEqual(first.body.items)
    expect(get.body.items).toEqual(first.body.items)
  })

  async function addWords(call: Awaited<ReturnType<typeof setup>>['call'], texts: string[]) {
    for (const text of texts) {
      await call('POST', '/api/words', {
        text,
        meanings: [{ partOfSpeech: null, description: `meaning of ${text}`, examples: [], alsoAccept: [] }],
      })
    }
  }
  const learningCount = (b: any) =>
    b.words.flatMap((w: any) => w.meanings).filter((m: any) => m.progress.stage === 'learning').length

  it('applies new settings to the next day plan', async () => {
    const { call } = await setup()
    await addWords(call, ['a1', 'b2', 'c3', 'd4', 'e5', 'f6', 'g7'])
    await call('POST', '/api/today/start')
    await call('PUT', '/api/settings', { dailyLearning: 1, queueSize: 1, shuffleSession: true, varyPrompt: true })
    const before = learningCount((await call('GET', '/api/bootstrap')).body)
    const next = await call('POST', '/api/today/start', undefined, undefined, '2026-10-18')
    expect(next.status).toBe(200)
    expect(next.body.items.filter((i: any) => i.kind === 'learning' || i.kind === 'intro').length).toBeLessThanOrEqual(1)
    const after = learningCount((await call('GET', '/api/bootstrap', undefined, undefined, '2026-10-18')).body)
    expect(after - before).toBeLessThanOrEqual(1)
  })

  it('does not add a word created after the PUT to an already started plan', async () => {
    const { call } = await setup()
    await addWords(call, ['a1', 'b2'])
    const first = await call('POST', '/api/today/start')
    await call('PUT', '/api/settings', { dailyLearning: 50, queueSize: 100, shuffleSession: true, varyPrompt: true })
    await addWords(call, ['late'])
    const again = await call('POST', '/api/today/start')
    expect(again.body.items).toEqual(first.body.items)
    const bootstrap = (await call('GET', '/api/bootstrap')).body
    const lateIds = bootstrap.words.find((w: any) => w.text === 'late').meanings.map((m: any) => m.id)
    expect(again.body.items.some((i: any) => lateIds.includes(i.meaningId))).toBe(false)
    expect((await call('GET', '/api/today')).body.items).toEqual(first.body.items)
  })
})
