import { env } from 'cloudflare:workers'
import { AnswerRepository } from '../../src/worker/repositories/answers'
import { MeaningRepository } from '../../src/worker/repositories/meanings'
import { progressToColumns, rowToMeaning, type MeaningRow } from '../../src/worker/repositories/mappers'
import { PlanRepository } from '../../src/worker/repositories/plans'
import { WordRepository } from '../../src/worker/repositories/words'
import type { MeaningInput } from '../../src/shared/api'
import type { Progress } from '../../src/shared/types'

const db = (env as unknown as { DB: D1Database }).DB
const words = new WordRepository(db)
const meanings = new MeaningRepository(db)
const plans = new PlanRepository(db)
const answers = new AnswerRepository(db)
const t = '2026-10-17T10:00:00.000Z'
const date = '2026-10-17'

const mi = (description: string): MeaningInput => ({ partOfSpeech: null, description, examples: [], alsoAccept: [] })

async function addWord(text: string, norm: string, ms: MeaningInput[]) {
  await db.batch([
    words.insertStmt(text, norm, t),
    ...ms.map((m) => meanings.insertForWordNormStmt(norm, m, t)),
  ])
  return (await words.findByNorm(norm))!
}

const items = (ids: number[]) => ids.map((meaningId) => ({ meaningId, kind: 'review' as const, mode: 'write' as const }))

describe('progressToColumns', () => {
  it('is the inverse of the progress part of rowToMeaning', async () => {
    const w = await addWord('Bank', 'bank', [mi('a')])
    const row = (await db.prepare('SELECT * FROM meanings WHERE id = ?').bind(w.meanings[0]!.id).first<MeaningRow>())!
    const progress = rowToMeaning(row).progress
    const cols = progressToColumns(progress)
    for (const [k, v] of Object.entries(cols)) expect(row[k as keyof MeaningRow]).toBe(v)
    expect(Object.keys(cols)).toHaveLength(13)
  })
})

describe('MeaningRepository.updateProgressStmt', () => {
  it('round-trips all 13 progress fields and nothing else', async () => {
    const w = await addWord('Bank', 'bank', [mi('a')])
    const before = w.meanings[0]!
    const p: Progress = {
      stage: 'learning',
      level: 2,
      levelCorrect: 1,
      reviewStep: 3,
      dueDate: '2026-11-01',
      lastCountedDate: '2026-10-16',
      learnNextAt: '2026-10-15T01:02:03.000Z',
      enteredLearningDate: '2026-10-10',
      lastAskedDate: '2026-10-14',
      firstStudiedDate: '2026-10-09',
      graduatedDate: '2026-10-12',
      correctCount: 7,
      wrongCount: 4,
    }
    await db.batch([meanings.updateProgressStmt(before.id, p)])
    const after = (await meanings.findById(before.id))!
    expect(after.progress).toEqual(p)
    expect({ ...after, progress: null }).toEqual({ ...before, progress: null })
  })
})

describe('MeaningRepository targeted start writes', () => {
  const p: Progress = {
    stage: 'new',
    level: null,
    levelCorrect: 0,
    reviewStep: null,
    dueDate: null,
    lastCountedDate: '2026-10-16',
    learnNextAt: '2026-10-15T01:02:03.000Z',
    enteredLearningDate: null,
    lastAskedDate: '2026-10-14',
    firstStudiedDate: '2026-10-09',
    graduatedDate: null,
    correctCount: 7,
    wrongCount: 4,
  }

  it('promoteStmt sets only the promotion columns, and only for a new meaning', async () => {
    const w = await addWord('Bank', 'bank', [mi('a')])
    const id = w.meanings[0]!.id
    await db.batch([meanings.updateProgressStmt(id, p)])
    await db.batch([meanings.promoteStmt(id, date)])
    expect((await meanings.findById(id))!.progress).toEqual({
      ...p,
      stage: 'learning',
      level: 1,
      levelCorrect: 0,
      learnNextAt: null,
      enteredLearningDate: date,
    })
    const review: Progress = { ...p, stage: 'review', reviewStep: 2, dueDate: '2026-11-01', learnNextAt: null }
    await db.batch([meanings.updateProgressStmt(id, review)])
    await db.batch([meanings.promoteStmt(id, date)])
    expect((await meanings.findById(id))!.progress).toEqual(review)
  })

  it('setLastAskedStmt sets only last_asked_date', async () => {
    const w = await addWord('Bank', 'bank', [mi('a')])
    const id = w.meanings[0]!.id
    const learning: Progress = { ...p, stage: 'learning', level: 2, levelCorrect: 1 }
    await db.batch([meanings.updateProgressStmt(id, learning)])
    await db.batch([meanings.setLastAskedStmt(id, date)])
    expect((await meanings.findById(id))!.progress).toEqual({ ...learning, lastAskedDate: date })
  })
})

describe('PlanRepository', () => {
  it('inserts items with positions 1..n and finds them by date', async () => {
    const w = await addWord('Bank', 'bank', [mi('a'), mi('b'), mi('c')])
    const ids = w.meanings.map((m) => m.id)
    await db.batch(plans.insertItemStmts(date, items(ids)))
    const found = (await plans.findByDate(date))!
    expect(found.map((i) => i.position)).toEqual([1, 2, 3])
    expect(found.map((i) => i.meaningId)).toEqual(ids)
    expect(found.every((i) => !i.answered && i.wordId === w.id && i.kind === 'review' && i.mode === 'write')).toBe(true)
    expect(await plans.findByDate('2026-10-18')).toBeNull()
  })

  it('findItem returns answeredAt', async () => {
    const w = await addWord('Bank', 'bank', [mi('a'), mi('b')])
    const [a, b] = w.meanings.map((m) => m.id) as [number, number]
    await db.batch([...plans.insertItemStmts(date, items([a, b])), plans.markAnsweredStmt(date, a, t)])
    expect((await plans.findItem(date, a))!.answeredAt).toBe(t)
    expect((await plans.findItem(date, b))!.answeredAt).toBeNull()
    expect(await plans.findItem(date, 99999)).toBeNull()
  })

  it('markAnsweredStmt leaves an answered row unchanged', async () => {
    const w = await addWord('Bank', 'bank', [mi('a')])
    const a = w.meanings[0]!.id
    await db.batch([...plans.insertItemStmts(date, items([a])), plans.markAnsweredStmt(date, a, t)])
    await db.batch([plans.markAnsweredStmt(date, a, '2026-10-17T11:00:00.000Z')])
    expect((await plans.findItem(date, a))!.answeredAt).toBe(t)
  })

  it('completes only when every row is answered', async () => {
    const w = await addWord('Bank', 'bank', [mi('a'), mi('b'), mi('c')])
    const ids = w.meanings.map((m) => m.id) as [number, number, number]
    await db.batch(plans.insertItemStmts(date, items(ids)))
    await db.batch([plans.markAnsweredStmt(date, ids[0], t), plans.markAnsweredStmt(date, ids[1], t)])
    await db.batch([plans.completeIfDoneStmt(date, t)])
    expect(await plans.isCompleted(date)).toBe(false)
    await db.batch([plans.markAnsweredStmt(date, ids[2], t), plans.completeIfDoneStmt(date, t)])
    expect(await plans.isCompleted(date)).toBe(true)
    await db.batch([plans.completeIfDoneStmt(date, t)])
    expect(await plans.isCompleted(date)).toBe(true)
  })

  it('does not complete a plan emptied by cascade', async () => {
    const w = await addWord('Bank', 'bank', [mi('a')])
    await db.batch([...plans.insertItemStmts(date, items([w.meanings[0]!.id])), plans.markAnsweredStmt(date, w.meanings[0]!.id, t)])
    await db.batch([words.deleteStmt(w.id)])
    await db.batch([plans.completeIfDoneStmt(date, t)])
    expect(await plans.isCompleted(date)).toBe(false)
  })

  it('completeStmt is unconditional and completionDates lists all', async () => {
    await db.batch([plans.completeStmt('2026-10-15', t), plans.completeStmt('2026-10-16', t), plans.completeStmt('2026-10-16', t)])
    expect((await plans.completionDates()).sort()).toEqual(['2026-10-15', '2026-10-16'])
  })
})

describe('AnswerRepository', () => {
  const base = { localDate: date, mode: 'write' as const, rawAnswer: 'x', usedHint: false, counted: true, createdAt: t }

  it('stores and finds an answer with its transition', async () => {
    const w = await addWord('Bank', 'bank', [mi('a')])
    const meaningId = w.meanings[0]!.id
    await db.batch([answers.insertStmt({ ...base, id: 'a1', meaningId, result: 'correct', usedHint: true, transition: 'level-up' })])
    expect(await answers.findById('a1')).toEqual({
      id: 'a1', meaningId, localDate: date, result: 'correct', counted: true, transition: 'level-up',
    })
    expect(await answers.findById('nope')).toBeNull()
  })

  it('stores a null transition and uncounted flag', async () => {
    const w = await addWord('Bank', 'bank', [mi('a')])
    await db.batch([answers.insertStmt({ ...base, id: 'a1', meaningId: w.meanings[0]!.id, result: 'wrong', counted: false, transition: null })])
    const found = (await answers.findById('a1'))!
    expect(found.counted).toBe(false)
    expect(found.transition).toBeNull()
  })

  it('summarises a date', async () => {
    const w = await addWord('Bank', 'bank', [mi('a'), mi('b'), mi('c'), mi('d')])
    const [a, b, c, d] = w.meanings.map((m) => m.id) as [number, number, number, number]
    await db.batch([
      answers.insertStmt({ ...base, id: '1', meaningId: a, result: 'correct', transition: 'graduated' }),
      answers.insertStmt({ ...base, id: '2', meaningId: b, result: 'correct', transition: null }),
      answers.insertStmt({ ...base, id: '3', meaningId: c, result: 'wrong', transition: null }),
      answers.insertStmt({ ...base, id: '4', meaningId: d, result: 'almost', transition: null }),
      answers.insertStmt({ ...base, id: '5', localDate: '2026-10-16', meaningId: a, result: 'wrong', transition: 'back-to-learning' }),
    ])
    const s = await answers.summaryForDate(date)
    expect(s.counts).toEqual({ correct: 2, hinted: 0, wrong: 1, almost: 1 })
    expect(s.transitions).toEqual([{ meaningId: a, wordText: 'Bank', transition: 'graduated' }])
  })

  it('rejects a second answer for the same (local_date, meaning_id)', async () => {
    const w = await addWord('Bank', 'bank', [mi('a')])
    const meaningId = w.meanings[0]!.id
    await db.batch([answers.insertStmt({ ...base, id: 'a1', meaningId, result: 'correct', transition: null })])
    await expect(
      db.batch([answers.insertStmt({ ...base, id: 'a2', meaningId, result: 'wrong', transition: null })]),
    ).rejects.toThrow(/UNIQUE/i)
    await db.batch([answers.insertStmt({ ...base, id: 'a3', localDate: '2026-10-16', meaningId, result: 'wrong', transition: null })])
  })

  it('drops answers of a deleted meaning from the summary', async () => {
    const w = await addWord('Bank', 'bank', [mi('a')])
    await db.batch([answers.insertStmt({ ...base, id: '1', meaningId: w.meanings[0]!.id, result: 'correct', transition: 'graduated' })])
    await db.batch([words.deleteStmt(w.id)])
    expect(await answers.summaryForDate(date)).toEqual({ counts: { correct: 0, hinted: 0, wrong: 0, almost: 0 }, transitions: [] })
  })
})

it('uses only the latest earlier session for this meaning, including unknown kinds', async () => {
  const { meanings: [a, b] } = await addWord('Bank', 'bank', [mi('river'), mi('money')])
  const base = { mode: 'write', rawAnswer: 'bank', result: 'correct', usedHint: false, counted: true, transition: null, createdAt: t } as const
  await db.batch([
    ...plans.insertItemStmts(date, [a!, b!].map(m => ({ meaningId: m.id, kind: 'learning', mode: 'write' }))),
    ...[a!, b!].map(m => answers.insertStmt({ ...base, meaningId: m.id, id: String(m.id), localDate: '2026-10-14', promptKind: 'description' })),
    answers.insertStmt({ ...base, meaningId: a!.id, id: 'old', localDate: '2026-10-15', promptKind: 'translation' }),
    answers.insertStmt({ ...base, meaningId: b!.id, id: 'legacy', localDate: '2026-10-16' }),
    ...[date, '2026-10-18'].map(d => answers.insertStmt({ ...base, meaningId: a!.id, id: d, localDate: d, promptKind: 'example' })),
  ])
  expect((await plans.findByDate(date))?.map(i => i.previousPromptKind)).toEqual(['translation', null])
})
