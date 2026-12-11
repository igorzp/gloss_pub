import { env } from 'cloudflare:workers'
import { createApp } from '../../src/worker/app'
import type { Env } from '../../src/worker/env'
import { apiCaller, makeKeys, meaning, sign } from './helpers'

const CLIENT_ID = 'cli-id.access'
const testEnv = env as unknown as Env
const cliEnv: Env = { ...testEnv, CLI_TOKEN_CLIENT_ID: CLIENT_ID }

async function setup(e: Env, claims: Parameters<typeof sign>[1]) {
  const { privateKey, jwks } = await makeKeys()
  const base = { 'Cf-Access-Jwt-Assertion': await sign(privateKey, claims), 'X-Local-Date': '2026-12-11' }
  return apiCaller(createApp({ jwks }), e, base)
}
const asCli = (e: Env = cliEnv) => setup(e, { email: null, common_name: CLIENT_ID })

describe('service token caller', () => {
  it('can check words', async () => {
    const call = await asCli()
    expect((await call('POST', '/api/words/check', { words: ['vivid'] })).status).toBe(200)
  })

  it('can batch add', async () => {
    const call = await asCli()
    const r = await call('POST', '/api/words/batch', { words: [{ text: 'vivid', meanings: [meaning('bright')] }] })
    expect(r.status).toBe(201)
  })

  it.each([
    ['GET', '/api/bootstrap'],
    ['POST', '/api/words'],
    ['DELETE', '/api/words/1'],
    ['PATCH', '/api/words/1'],
    ['GET', '/api/today'],
    ['PUT', '/api/settings'],
    ['GET', '/api/health'],
    ['GET', '/api/words/check'],
    ['POST', '/api/words/check/'],
    ['POST', '/api/words/check/x'],
    ['POST', '/api/WORDS/CHECK'],
    ['POST', '/api/words/batch/'],
    ['OPTIONS', '/api/words/check'],
  ])('cannot %s %s', async (method, path) => {
    const call = await asCli()
    const body = method === 'GET' || method === 'DELETE' || method === 'OPTIONS' ? undefined : { words: ['vivid'] }
    const r = await call(method, path, body)
    expect(r.status).toBe(403)
    expect(r.body).toEqual({ error: 'forbidden' })
  })

  it('cannot HEAD the check route', async () => {
    const { privateKey, jwks } = await makeKeys()
    const token = await sign(privateKey, { email: null, common_name: CLIENT_ID })
    const res = await createApp({ jwks }).request(
      'https://gloss.example.workers.dev/api/words/check',
      { method: 'HEAD', headers: { 'Cf-Access-Jwt-Assertion': token, 'X-Local-Date': '2026-12-11' } },
      cliEnv,
    )
    expect(res.status).toBe(403)
  })

  it('wrong client id is unauthorized', async () => {
    const call = await setup(cliEnv, { email: null, common_name: 'other.access' })
    expect((await call('POST', '/api/words/check', { words: ['vivid'] })).status).toBe(401)
  })

  it('no client id configured rejects every service token', async () => {
    for (const e of [testEnv, { ...testEnv, CLI_TOKEN_CLIENT_ID: '' }]) {
      const withName = await setup(e, { email: null, common_name: CLIENT_ID })
      expect((await withName('POST', '/api/words/check', { words: ['vivid'] })).status).toBe(401)
      const emptyName = await setup(e, { email: null, common_name: '' })
      expect((await emptyName('POST', '/api/words/check', { words: ['vivid'] })).status).toBe(401)
    }
  })

  it('token with neither email nor common_name is unauthorized', async () => {
    const call = await setup(cliEnv, { email: null })
    expect((await call('POST', '/api/words/check', { words: ['vivid'] })).status).toBe(401)
  })

  it('empty email does not count as the owner', async () => {
    const call = await setup(cliEnv, { email: '' })
    expect((await call('GET', '/api/bootstrap')).status).toBe(401)
  })

  it('owner token still reaches everything', async () => {
    const call = await setup(cliEnv, {})
    expect((await call('GET', '/api/bootstrap')).status).toBe(200)
    expect((await call('POST', '/api/words/check', { words: ['vivid'] })).status).toBe(200)
  })
})
