import { env } from 'cloudflare:workers'
import { createApp } from '../../src/worker/app'
import type { Env } from '../../src/worker/env'
import { apiCaller, makeKeys, meaning, sign } from './helpers'

const testEnv = env as unknown as Env

async function setup(e: Env = testEnv) {
  const { privateKey, jwks } = await makeKeys()
  const base = { 'Cf-Access-Jwt-Assertion': await sign(privateKey), 'X-Local-Date': '2026-12-11' }
  return apiCaller(createApp({ jwks }), e, base)
}

const word = (text: string, description = `${text} means something`) => ({ text, meanings: [meaning(description)] })

async function wordCount() {
  const row = await testEnv.DB.prepare('SELECT COUNT(*) AS n FROM words').first<{ n: number }>()
  return row!.n
}

describe('POST /api/words/batch', () => {
  it('adds several words in one call', async () => {
    const call = await setup()
    const r = await call('POST', '/api/words/batch', { words: [word('vivid'), word('rotten'), word('tenacious')] })
    expect(r.status).toBe(201)
    expect(r.body.added.map((w: any) => w.text)).toEqual(['vivid', 'rotten', 'tenacious'])
    expect(r.body.added.every((w: any) => w.meanings.length === 1)).toBe(true)
    expect(r.body.skipped).toEqual([])
    const boot = await call('GET', '/api/bootstrap')
    expect(boot.body.words).toHaveLength(3)
  })

  it('skips words already in the list', async () => {
    const call = await setup()
    const bank = await call('POST', '/api/words', { text: 'bank', meanings: [meaning('side of a river')] })
    const r = await call('POST', '/api/words/batch', { words: [word('Bank', 'other'), word('vivid')] })
    expect(r.status).toBe(201)
    expect(r.body.added.map((w: any) => w.text)).toEqual(['vivid'])
    expect(r.body.skipped).toEqual([{ text: 'Bank', existingWordId: bank.body.word.id }])
    const boot = await call('GET', '/api/bootstrap')
    const stored = boot.body.words.find((w: any) => w.text === 'bank')
    expect(stored.meanings.map((x: any) => x.description)).toEqual(['side of a river'])
  })

  it('skips repeats within one request, first wins', async () => {
    const call = await setup()
    const r = await call('POST', '/api/words/batch', { words: [word('vivid', 'A'), word('VIVID', 'B')] })
    expect(r.body.added).toHaveLength(1)
    expect(r.body.added[0].meanings[0].description).toBe('A')
    expect(r.body.skipped).toEqual([{ text: 'VIVID', existingWordId: null }])
  })

  it('returns 201 with nothing added when every word exists', async () => {
    const call = await setup()
    await call('POST', '/api/words', word('vivid'))
    const r = await call('POST', '/api/words/batch', { words: [word('vivid')] })
    expect(r.status).toBe(201)
    expect(r.body.added).toEqual([])
    expect(await wordCount()).toBe(1)
  })

  it('new meanings start as New', async () => {
    const call = await setup()
    const r = await call('POST', '/api/words/batch', { words: [word('vivid'), word('rotten')] })
    expect(r.body.added.flatMap((w: any) => w.meanings.map((x: any) => x.progress.stage))).toEqual(['new', 'new'])
  })

  it('is all or nothing', async () => {
    let meaningInserts = 0
    const db = new Proxy(testEnv.DB, {
      get(target, prop) {
        if (prop === 'prepare') {
          return (sql: string) => {
            if (sql.includes('INSERT INTO meanings') && ++meaningInserts === 2) {
              return target.prepare('INSERT INTO no_such_table VALUES (1)')
            }
            return target.prepare(sql)
          }
        }
        const v = Reflect.get(target, prop)
        return typeof v === 'function' ? v.bind(target) : v
      },
    })
    const call = await setup({ ...testEnv, DB: db })
    const r = await call('POST', '/api/words/batch', { words: [word('vivid'), word('rotten')] })
    expect(r.status).toBe(500)
    expect(await wordCount()).toBe(0)
  })

  it('rejects an empty list, more than 50 words and an invalid word', async () => {
    const call = await setup()
    expect((await call('POST', '/api/words/batch', { words: [] })).status).toBe(400)
    const many = Array.from({ length: 51 }, (_, i) => word(`w${i}`))
    expect((await call('POST', '/api/words/batch', { words: many })).status).toBe(400)
    const bad = await call('POST', '/api/words/batch', { words: [{ text: 'vivid', meanings: [] }] })
    expect(bad.status).toBe(400)
    expect(bad.body.error).toBe('validation')
  })
})

describe('POST /api/words/batch retry', () => {
  it('retries once when a concurrent add hits the unique constraint', async () => {
    let batches = 0
    const db = new Proxy(testEnv.DB, {
      get(target, prop) {
        if (prop === 'batch') {
          return async (stmts: D1PreparedStatement[]) => {
            if (++batches === 1) {
              // Another request adds "vivid" between the lookup and this batch.
              await target.prepare("INSERT INTO words (text, text_norm, created_at) VALUES ('vivid', 'vivid', 'x')").run()
            }
            return target.batch(stmts)
          }
        }
        const v = Reflect.get(target, prop)
        return typeof v === 'function' ? v.bind(target) : v
      },
    })
    const call = await setup({ ...testEnv, DB: db })
    const r = await call('POST', '/api/words/batch', { words: [word('vivid'), word('rotten')] })
    expect(r.status).toBe(201)
    expect(r.body.added.map((w: any) => w.text)).toEqual(['rotten'])
    expect(r.body.skipped).toEqual([{ text: 'vivid', existingWordId: expect.any(Number) }])
    expect(batches).toBe(2)
  })
})
