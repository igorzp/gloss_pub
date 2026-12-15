import { env } from 'cloudflare:workers'
import { vi } from 'vitest'
import { WordRepository } from '../../src/worker/repositories/words'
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

  it('start keeps the unshuffled order when shuffle is off', async () => {
    const { call, seed } = await setup()
    const words = await seed('Apple', 'Table', 'Chair', 'House', 'River', 'Cloud')
    await call('PUT', '/api/settings', { dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: true })
    const r = await call('POST', '/api/today/start')
    expect(r.body.items.map((it: any) => it.meaningId)).toEqual(words.map((w) => w.meanings[0].id))
  })

  it('start picks the same items when shuffle is on', async () => {
    const { call, seed } = await setup()
    const words = await seed('Apple', 'Table', 'Chair', 'House', 'River', 'Cloud')
    const ids = words.map((w) => w.meanings[0].id).sort((a: number, b: number) => a - b)
    const preview = (await call('GET', '/api/today')).body.preview
    expect(preview).toEqual({ reviews: 0, learning: 6 })
    const r = await call('POST', '/api/today/start')
    expect(r.body.items.map((it: any) => it.meaningId).sort((a: number, b: number) => a - b)).toEqual(ids)
    expect(r.body.items.every((it: any) => it.kind === 'intro' && it.mode === 'choose')).toBe(true)
    const again = await call('POST', '/api/today/start')
    expect(again.body.items).toEqual(r.body.items)
  })

  it('start with nothing to do', async () => {
    const { call } = await setup()
    const r = await call('POST', '/api/today/start')
    expect(r.status).toBe(200)
    expect(r.body.items).toBeNull()
    expect(r.body.completed).toBe(true)
    expect(r.body.streak).toBe(1)
  })

  it.each(['To   RUNS', 'runs'])('Write accepts the sibling form "%s" without listing words', async (raw) => {
    const { call, seed } = await setup()
    const created = await call('POST', '/api/words', {
      text: 'run',
      meanings: [
        { partOfSpeech: 'verb', description: 'move quickly', examples: [], alsoAccept: [] },
        { partOfSpeech: 'noun', description: 'a jog', examples: [], alsoAccept: ['runs'] },
      ],
    })
    const [verb, noun] = created.body.word.meanings
    await seed('runs')
    await call('POST', '/api/today/start')
    const list = vi.spyOn(WordRepository.prototype, 'listAll')
    try {
      const r = await call('POST', '/api/answers', write(verb.id, raw))
      expect(r.body.result).toBe('correct')
      expect(list).not.toHaveBeenCalled()
      expect(await testEnv.DB.prepare('SELECT raw_answer FROM answers').first('raw_answer')).toBe(raw)
    } finally {
      list.mockRestore()
    }
    const r = await call('POST', '/api/answers', write(noun.id, 'To   RUNS'))
    expect(r.body.result).toBe('wrong')
  })

  it('Write prioritizes another saved word over Almost and allows retry with the same ID', async () => {
    const { call, seed } = await setup()
    const [plane, plant] = await seed('plane', 'plant')
    await call('POST', '/api/today/start')
    const body = write(plane.meanings[0].id, 'plant')
    expect(await call('POST', '/api/answers', body)).toEqual({
      status: 409, body: { error: 'another_word', wordId: plant.id },
    })
    expect(await testEnv.DB.prepare('SELECT COUNT(*) AS n FROM answers').first('n')).toBe(0)
    const retry = await call('POST', '/api/answers', { ...body, rawAnswer: 'plane' })
    expect(retry.body.result).toBe('correct')
    expect(retry.body.meaning.progress.levelCorrect).toBe(1)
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

  it.each(['Apple', 'Table', ''])('Choose logs the selected spelling "%s" without listing words', async (text) => {
    const { call, seed } = await setup()
    const words = await seed('Apple', 'Table', 'Chair', 'House')
    await call('POST', '/api/today/start')
    const body = choose(words[0].meanings[0].id, words.find(w => w.text === text)?.id ?? 999999)
    const list = vi.spyOn(WordRepository.prototype, 'listAll')
    try {
      const response = await call('POST', '/api/answers', body)
      expect(response.status).toBe(200)
      expect(response.body.result).toBe(text === 'Apple' ? 'correct' : 'wrong')
      expect(await call('POST', '/api/answers', body)).toEqual(response)
      expect(list).not.toHaveBeenCalled()
      const log = await testEnv.DB.prepare('SELECT raw_answer FROM answers').all()
      expect(log.results).toEqual([{ raw_answer: text }])
    } finally {
      list.mockRestore()
    }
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

  it('unknown meaning', async () => {
    const { call, seed } = await setup()
    await seed('Apple', 'Table')
    await call('POST', '/api/today/start')
    const r = await call('POST', '/api/answers', write(999999, 'apple'))
    expect(r.status).toBe(404)
    expect(r.body).toEqual({ error: 'not_found' })
  })

  it('concurrent answer with another id for the same item', async () => {
    const { call, seed, meaning } = await setup()
    const [apple] = await seed('Apple', 'Table')
    await call('POST', '/api/today/start')
    const id = apple.meanings[0].id
    const before = await meaning(id)
    // The other request's answer row landed, but this request already saw the item unanswered.
    await testEnv.DB.prepare(
      `INSERT INTO answers (id, meaning_id, local_date, mode, raw_answer, result, used_hint, counted, transition, created_at)
       VALUES ('other', ?, '2026-10-17', 'write', 'apple', 'correct', 0, 1, NULL, ?)`,
    )
      .bind(id, NOW)
      .run()
    const r = await call('POST', '/api/answers', write(id, 'apple'))
    expect(r.status).toBe(409)
    expect(r.body).toEqual({ error: 'already_answered' })
    const rows = await testEnv.DB.prepare('SELECT id FROM answers').all<{ id: string }>()
    expect(rows.results.map((x) => x.id)).toEqual(['other'])
    expect((await meaning(id)).progress).toEqual(before.progress)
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
    expect(r.body).toEqual({ error: 'validation', issues: ['mode: this item must be answered in write mode'] })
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

  it('delete word mid-session completes', async () => {
    const { call, seed } = await setup()
    const [apple, table] = await seed('Apple', 'Table')
    await call('POST', '/api/today/start')
    await call('POST', '/api/answers', write(apple.meanings[0].id, 'apple'))
    const d = await call('DELETE', `/api/words/${table.id}`)
    expect(d.status).toBe(200)
    const today = await call('GET', '/api/today')
    expect(today.body.completed).toBe(true)
  })

  it('delete after midnight completes yesterday', async () => {
    const { call, seed, headers } = await setup()
    const [apple, table] = await seed('Apple', 'Table')
    await call('POST', '/api/today/start')
    await call('POST', '/api/answers', write(apple.meanings[0].id, 'apple'))
    const tomorrow = { ...headers, 'X-Local-Date': '2026-10-18' }
    const d = await call('DELETE', `/api/meanings/${table.meanings[0].id}`, undefined, tomorrow)
    expect(d.status).toBe(200)
    const yesterday = await call('GET', '/api/today')
    expect(yesterday.body.completed).toBe(true)
  })

  it('summary pinned to the session date', async () => {
    const { call, seed, headers } = await setup()
    const [apple, table] = await seed('Apple', 'Table')
    await call('POST', '/api/today/start')
    await call('POST', '/api/answers', write(apple.meanings[0].id, 'apple'))
    await call('POST', '/api/answers', write(table.meanings[0].id, 'nope'))
    const tomorrow = { ...headers, 'X-Local-Date': '2026-10-18' }
    const r = await call('GET', '/api/today/summary?date=2026-10-17', undefined, tomorrow)
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ date: '2026-10-17', counts: { correct: 1, hinted: 0, wrong: 1, almost: 0 }, streak: 1 })
    const dflt = await call('GET', '/api/today/summary', undefined, tomorrow)
    expect(dflt.body).toMatchObject({ date: '2026-10-18', counts: { correct: 0, hinted: 0, wrong: 0, almost: 0 } })
    for (const bad of ['2026-10-16', '2026-10-19', 'nope']) {
      const b = await call('GET', `/api/today/summary?date=${bad}`, undefined, tomorrow)
      expect(b.status).toBe(400)
      expect(b.body).toEqual({ error: 'validation', issues: ['date must be today or yesterday'] })
    }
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
      counts: { correct: 1, hinted: 0, wrong: 1, almost: 0 },
      transitions: [{ meaningId: apple.meanings[0].id, wordText: 'Apple', transition: 'graduated' }],
      streak: 1,
    })
  })

  it('summary reports hinted-correct answers separately', async () => {
    const { call, seed } = await setup()
    const [apple, table] = await seed('Apple', 'Table')
    await call('POST', '/api/today/start')
    await call('POST', '/api/answers', write(apple.meanings[0].id, 'apple', { usedHint: true }))
    await call('POST', '/api/answers', write(table.meanings[0].id, 'table'))
    const r = await call('GET', '/api/today/summary')
    expect(r.body.counts).toEqual({ correct: 1, hinted: 1, wrong: 0, almost: 0 })
  })
})

it('returns the last daily prompt on start and resume without changing it on replay', async () => {
  const { call, seed, headers } = await setup()
  const [a, b, c] = await seed('Apple', 'Table', 'Chair', 'Desk')
  await call('POST', '/api/today/start')
  const choice = choose(a.meanings[0].id, b.id, { promptKind: 'example' })
  expect((await call('POST', '/api/answers', choice)).body.result).toBe('wrong')
  expect((await call('POST', '/api/answers', { ...choice, promptKind: 'description' })).status).toBe(200)
  expect((await call('POST', '/api/answers', write(b.meanings[0].id, 'table', { usedHint: true, promptKind: 'translation' }))).body.counted).toBe(false)
  expect((await call('POST', '/api/answers', write(c.meanings[0].id, 'chair'))).status).toBe(200)
  const tomorrow = { ...headers, 'X-Local-Date': '2026-10-18' }
  const start = await call('POST', '/api/today/start', undefined, tomorrow)
  expect(start.body.items).toEqual(expect.arrayContaining([
    expect.objectContaining({ wordId: a.id, previousPromptKind: 'example' }),
    expect.objectContaining({ wordId: b.id, previousPromptKind: 'translation' }),
    expect.objectContaining({ wordId: c.id, previousPromptKind: null }),
  ]))
  expect((await call('GET', '/api/today', undefined, tomorrow)).body.items).toEqual(start.body.items)
})

it('rejects unknown prompt types before recording an answer', async () => {
  const { call, seed } = await setup()
  const [a] = await seed('Apple')
  await call('POST', '/api/today/start')
  const input = write(a.meanings[0].id, 'apple')
  expect((await call('POST', '/api/answers', { ...input, promptKind: 'other' })).status).toBe(400)
  expect((await call('POST', '/api/answers', { ...input, promptKind: 'description' })).status).toBe(200)
})
