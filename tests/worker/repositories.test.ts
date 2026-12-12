import { env } from 'cloudflare:workers'
import { MeaningRepository } from '../../src/worker/repositories/meanings'
import { SettingsRepository } from '../../src/worker/repositories/settings'
import { WordRepository } from '../../src/worker/repositories/words'
import type { MeaningInput } from '../../src/shared/api'

const db = (env as unknown as { DB: D1Database }).DB
const words = new WordRepository(db)
const meanings = new MeaningRepository(db)
const t = '2026-10-17T10:00:00.000Z'

const m1: MeaningInput = {
  partOfSpeech: 'noun',
  description: 'the side of a river',
  examples: ['We sat on the bank.'],
  alsoAccept: ['banks'],
}
const m2: MeaningInput = {
  partOfSpeech: 'noun',
  description: 'a financial institution',
  examples: [],
  alsoAccept: [],
}
const m3: MeaningInput = { partOfSpeech: null, description: 'to tilt', examples: [], alsoAccept: [] }

async function addWord(text: string, norm: string, ms: MeaningInput[]) {
  await db.batch([
    words.insertStmt(text, norm, t),
    ...ms.map((m) => meanings.insertForWordNormStmt(norm, m, t)),
  ])
  return (await words.findByNorm(norm))!
}

describe('repositories', () => {
  it('inserts a word and two meanings in one batch', async () => {
    const w = await addWord('Bank', 'bank', [m1, m2])
    expect(w.text).toBe('Bank')
    expect(w.meanings.map((m) => m.position)).toEqual([1, 2])
    expect(w.meanings[0]!.examples).toEqual(['We sat on the bank.'])
    expect(w.meanings[0]!.alsoAccept).toEqual(['banks'])
    expect(w.meanings[0]!.progress.stage).toBe('new')
    expect(w.meanings[0]!.progress.correctCount).toBe(0)
  })

  it('listAll orders words by text_norm and meanings by position', async () => {
    await addWord('zebra', 'zebra', [m1])
    await addWord('apple', 'apple', [m1, m2])
    const all = await words.listAll()
    expect(all.map((w) => w.text)).toEqual(['apple', 'zebra'])
    expect(all[0]!.meanings.map((m) => m.position)).toEqual([1, 2])
  })

  it('updateTextStmt leaves progress untouched', async () => {
    const w = await addWord('bank', 'bank', [m1])
    const id = w.meanings[0]!.id
    await db
      .prepare("UPDATE meanings SET stage='review', review_step=2, due_date='2026-10-20' WHERE id=?")
      .bind(id)
      .run()
    const before = (await meanings.findById(id))!
    await meanings.updateTextStmt(id, { ...m1, description: 'edge of water' }).run()
    const after = (await meanings.findById(id))!
    expect(after.description).toBe('edge of water')
    expect(after.progress).toEqual(before.progress)
    expect(after.progress.stage).toBe('review')
  })

  it('renumbers after deleting the middle meaning', async () => {
    const w = await addWord('bank', 'bank', [m1, m2, m3])
    const [a, b, c] = w.meanings
    await db.batch([meanings.deleteStmt(b!.id), meanings.renumberStmt(w.id)])
    const after = (await words.findById(w.id))!
    expect(after.meanings.map((m) => m.position)).toEqual([1, 2])
    expect(after.meanings.map((m) => m.id)).toEqual([a!.id, c!.id])
  })

  it('setLearnNextStmt sets learnNextAt', async () => {
    const w = await addWord('bank', 'bank', [m1])
    const id = w.meanings[0]!.id
    await meanings.setLearnNextStmt(id, t).run()
    expect((await meanings.findById(id))!.progress.learnNextAt).toBe(t)
  })

  it('updateTextStmt and deleteStmt on words', async () => {
    const w = await addWord('bank', 'bank', [m1])
    await words.updateTextStmt(w.id, 'Banks', 'banks').run()
    expect((await words.findById(w.id))!.text).toBe('Banks')
    await words.deleteStmt(w.id).run()
    expect(await words.findById(w.id)).toBeNull()
  })

  it('insertForWordIdStmt appends at the next position', async () => {
    const w = await addWord('bank', 'bank', [m1])
    await meanings.insertForWordIdStmt(w.id, m2, t).run()
    expect((await words.findById(w.id))!.meanings.map((m) => m.position)).toEqual([1, 2])
  })

  it('maps every progress column', async () => {
    const w = await addWord('bank', 'bank', [m1])
    const id = w.meanings[0]!.id
    await db
      .prepare(
        `UPDATE meanings SET stage='learning', level=2, level_correct=3, review_step=4, due_date='2026-01-01',
         last_counted_date='2026-01-02', learn_next_at='2026-01-03T00:00:00Z', entered_learning_date='2026-01-04',
         last_asked_date='2026-01-05', first_studied_date='2026-01-06', graduated_date='2026-01-07',
         correct_count=8, wrong_count=9 WHERE id=?`,
      )
      .bind(id)
      .run()
    const expected = {
      stage: 'learning', level: 2, levelCorrect: 3, reviewStep: 4, dueDate: '2026-01-01',
      lastCountedDate: '2026-01-02', learnNextAt: '2026-01-03T00:00:00Z', enteredLearningDate: '2026-01-04',
      lastAskedDate: '2026-01-05', firstStudiedDate: '2026-01-06', graduatedDate: '2026-01-07',
      correctCount: 8, wrongCount: 9,
    }
    expect((await meanings.findById(id))!.progress).toEqual(expected)
    expect((await words.findById(w.id))!.meanings[0]!.progress).toEqual(expected)
  })

  it('settings.get returns the seeded settings', async () => {
    expect(await new SettingsRepository(db).get()).toEqual({ dailyLearning: 10, queueSize: 15, shuffleSession: true, varyPrompt: true })
  })

  it('findById of a missing id returns null', async () => {
    expect(await words.findById(999)).toBeNull()
    expect(await meanings.findById(999)).toBeNull()
    expect(await words.findByNorm('nope')).toBeNull()
  })
})
