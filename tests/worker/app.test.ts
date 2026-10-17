import { env } from 'cloudflare:workers'
import { createApp } from '../../src/worker/app'
import type { Env } from '../../src/worker/env'
import { makeKeys, sign } from './helpers'

const URL_ = 'https://gloss.example.workers.dev'
const testEnv = env as unknown as Env

async function setup() {
  const { privateKey, jwks } = await makeKeys()
  const token = await sign(privateKey)
  return { app: createApp({ jwks }), headers: { 'Cf-Access-Jwt-Assertion': token } }
}

describe('api app', () => {
  it('rejects /api/health without a token', async () => {
    const { app } = await setup()
    const res = await app.request(`${URL_}/api/health`, {}, testEnv)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'unauthorized' })
  })

  it('serves /api/health with a valid token', async () => {
    const { app, headers } = await setup()
    const res = await app.request(`${URL_}/api/health`, { headers }, testEnv)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { ok: boolean; version: unknown; db: unknown }
    expect(body.ok).toBe(true)
    expect(typeof body.version).toBe('string')
    expect(body.db).toEqual({ dailyLearning: 10, queueSize: 15 })
  })

  it('returns 500 settings_missing when the settings row is gone', async () => {
    const { app, headers } = await setup()
    await testEnv.DB.prepare('DELETE FROM settings').run()
    const res = await app.request(`${URL_}/api/health`, { headers }, testEnv)
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'settings_missing' })
  })

  it('returns JSON 404 for unknown api routes', async () => {
    const { app, headers } = await setup()
    const res = await app.request(`${URL_}/api/nope`, { headers: { ...headers, 'X-Local-Date': '2026-10-17' } }, testEnv)
    expect(res.status).toBe(404)
    expect(res.headers.get('content-type')).toContain('application/json')
    expect(await res.json()).toEqual({ error: 'not_found' })
  })

  it('skips the guard on localhost when DEV_SKIP_ACCESS is set', async () => {
    const { app } = await setup()
    const e = { ...testEnv, DEV_SKIP_ACCESS: 'true' }
    const res = await app.request('http://localhost/api/health', {}, e)
    expect(res.status).toBe(200)
  })

  it('skips the guard on 127.0.0.1 when DEV_SKIP_ACCESS is set', async () => {
    const { app } = await setup()
    const e = { ...testEnv, DEV_SKIP_ACCESS: 'true' }
    const res = await app.request('http://127.0.0.1/api/health', {}, e)
    expect(res.status).toBe(200)
  })

  it('ignores DEV_SKIP_ACCESS on non-local hosts', async () => {
    const { app } = await setup()
    const e = { ...testEnv, DEV_SKIP_ACCESS: 'true' }
    const res = await app.request(`${URL_}/api/health`, {}, e)
    expect(res.status).toBe(401)
  })
})
