import { env } from 'cloudflare:workers'
import type { Env } from '../../src/worker/env'
import { AnswerRepository } from '../../src/worker/repositories/answers'
import { MeaningRepository } from '../../src/worker/repositories/meanings'
import { PlanRepository } from '../../src/worker/repositories/plans'
import { WordRepository } from '../../src/worker/repositories/words'
import { servicesFor } from '../../src/worker/services'
import { SessionService } from '../../src/worker/services/session'
import { date, measureWords, seedVocabulary } from './answer-lookup-fixture'

it('measures vocabulary reads for 5,000 meanings', async () => {
  const worker = env as unknown as Env
  const db = worker.DB
  await seedVocabulary(db)
  const meter = measureWords(db)
  const words = new WordRepository(meter.db)
  const all = await words.listAll()
  expect(all).toHaveLength(5000)
  expect(all.every(w => w.meanings.length === 1)).toBe(true)
  expect(meter.rows()).toBeGreaterThanOrEqual(10000)

  const now = () => date + 'T10:00:00.000Z'
  const session = new SessionService({
    db, words, now, settings: servicesFor(worker, now).settings,
    meanings: new MeaningRepository(db),
    answers: new AnswerRepository(db),
    plans: new PlanRepository(db),
  })
  let meaningId = 0
  for (const scenario of ['choose', 'exact', 'miss'] as const) {
    const samples: number[] = []
    const reads = new Set<number>()
    for (let i = 0; i < 11; i++) {
      meaningId++
      const input = {
        id: crypto.randomUUID(), date, meaningId, usedHint: false,
        ...(scenario === 'choose'
          ? { mode: 'choose' as const, chosenWordId: meaningId }
          : { mode: 'write' as const, rawAnswer: scenario === 'exact' ? 'word' + meaningId : 'unrelated' }),
      }
      const before = meter.rows()
      const start = performance.now()
      const result = await session.answer(date, input)
      const elapsed = performance.now() - start
      expect(result.ok && result.value.result).toBe(scenario === 'miss' ? 'wrong' : 'correct')
      reads.add(meter.rows() - before)
      if (i >= 2) samples.push(elapsed)
    }
    expect(reads.size).toBe(1)
    if (scenario !== 'miss') {
      expect([...reads][0]).toBeGreaterThan(0)
      expect([...reads][0]).toBeLessThanOrEqual(scenario === 'choose' ? 1 : 4)
    }
    console.log(scenario, 'rows read', [...reads][0], 'median ms', samples.sort((a, b) => a - b)[4])
  }
}, 30000)
