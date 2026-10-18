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
  async function call(method: string, path: string, body?: unknown, raw?: string) {
    const res = await app.request(
      `${URL_}${path}`,
      {
        method,
        headers: body === undefined && raw === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
        body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
      },
      testEnv,
    )
    expect(res.headers.get('content-type')).toContain('application/json')
    return { status: res.status, body: (await res.json()) as any }
  }
  return { call }
}

describe('PUT /api/settings', () => {
  it('saves settings and bootstrap returns them', async () => {
    const { call } = await setup()
    const r = await call('PUT', '/api/settings', { dailyLearning: 5, queueSize: 8 })
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ settings: { dailyLearning: 5, queueSize: 8 } })
    const b = await call('GET', '/api/bootstrap')
    expect(b.body.settings).toEqual({ dailyLearning: 5, queueSize: 8 })
  })

  it.each([
    [{ dailyLearning: 0, queueSize: 8 }],
    [{ dailyLearning: -1, queueSize: 8 }],
    [{ dailyLearning: 2.5, queueSize: 8 }],
    [{ dailyLearning: 51, queueSize: 8 }],
    [{ dailyLearning: 'abc', queueSize: 8 }],
    [{ dailyLearning: 5, queueSize: 0 }],
    [{ dailyLearning: 5, queueSize: 101 }],
    [{ queueSize: 8 }],
    [{ dailyLearning: 5 }],
  ])('rejects %j', async (payload) => {
    const { call } = await setup()
    const r = await call('PUT', '/api/settings', payload)
    expect(r.status).toBe(400)
    expect(r.body.error).toBe('validation')
    expect((await call('GET', '/api/bootstrap')).body.settings).toEqual({ dailyLearning: 10, queueSize: 15 })
  })

  it('rejects a non-JSON body', async () => {
    const { call } = await setup()
    const r = await call('PUT', '/api/settings', undefined, 'not json')
    expect(r.status).toBe(400)
    expect(r.body.error).toBe('validation')
  })

  it('accepts the range boundaries', async () => {
    const { call } = await setup()
    expect((await call('PUT', '/api/settings', { dailyLearning: 1, queueSize: 1 })).status).toBe(200)
    expect((await call('PUT', '/api/settings', { dailyLearning: 50, queueSize: 100 })).status).toBe(200)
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
    await call('PUT', '/api/settings', { dailyLearning: 1, queueSize: 1 })
    const again = await call('POST', '/api/today/start')
    const get = await call('GET', '/api/today')
    expect(again.body.items).toEqual(first.body.items)
    expect(get.body.items).toEqual(first.body.items)
  })
})
