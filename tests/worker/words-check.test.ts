import { env } from 'cloudflare:workers'
import { createApp } from '../../src/worker/app'
import { apiCaller, makeKeys, meaning, sign } from './helpers'

async function setup() {
  const { privateKey, jwks } = await makeKeys()
  const base = { 'Cf-Access-Jwt-Assertion': await sign(privateKey), 'X-Local-Date': '2026-12-11' }
  return apiCaller(createApp({ jwks }), env, base)
}

describe('POST /api/words/check', () => {
  it('reports known and unknown words in request order', async () => {
    const call = await setup()
    const bank = await call('POST', '/api/words', { text: 'bank', meanings: [meaning('side of a river')] })
    const r = await call('POST', '/api/words/check', { words: ['vivid', 'Bank', 'tenacious'] })
    expect(r.status).toBe(200)
    expect(r.body).toEqual({
      results: [
        { text: 'vivid', known: false, wordId: null },
        { text: 'Bank', known: true, wordId: bank.body.word.id },
        { text: 'tenacious', known: false, wordId: null },
      ],
    })
  })

  it('matches with the same normalisation as duplicates', async () => {
    const call = await setup()
    await call('POST', '/api/words', { text: 'Bank', meanings: [meaning('x')] })
    const r = await call('POST', '/api/words/check', { words: ['  BANK ', 'bank'] })
    expect(r.body.results.map((x: any) => [x.text, x.known])).toEqual([
      ['BANK', true],
      ['bank', true],
    ])
  })

  it('rejects an empty list and more than 200 words', async () => {
    const call = await setup()
    const empty = await call('POST', '/api/words/check', { words: [] })
    expect(empty.status).toBe(400)
    expect(empty.body.error).toBe('validation')
    const many = await call('POST', '/api/words/check', { words: Array.from({ length: 201 }, (_, i) => `w${i}`) })
    expect(many.status).toBe(400)
  })

  it('rejects a word longer than 100 characters', async () => {
    const call = await setup()
    const r = await call('POST', '/api/words/check', { words: ['a'.repeat(101)] })
    expect(r.status).toBe(400)
  })

  it('handles 200 words in one call', async () => {
    const call = await setup()
    const words = Array.from({ length: 200 }, (_, i) => `word${i}`)
    const r = await call('POST', '/api/words/check', { words })
    expect(r.status).toBe(200)
    expect(r.body.results).toHaveLength(200)
    expect(r.body.results.every((x: any) => x.known === false)).toBe(true)
  })
})
