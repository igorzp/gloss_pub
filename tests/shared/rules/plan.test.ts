import { describe, expect, it } from 'vitest'
import { buildDailyPlan } from '../../../src/shared/rules/plan'
import type { Settings } from '../../../src/shared/types'
import { meaning } from '../factories'

const today = '2026-10-17'
const settings: Settings = { dailyLearning: 10, queueSize: 15 }

function learning(id: number, extra: Record<string, unknown> = {}) {
  return meaning({
    id,
    progress: {
      stage: 'learning',
      level: 1,
      enteredLearningDate: '2026-10-01',
      firstStudiedDate: '2026-10-02',
      lastAskedDate: '2026-10-16',
      ...extra,
    },
  })
}

function due(id: number, dueDate: string, extra: Record<string, unknown> = {}) {
  return meaning({ id, progress: { stage: 'review', level: null, reviewStep: 0, dueDate, ...extra } })
}

describe('buildDailyPlan', () => {
  it('empty input', () => {
    expect(buildDailyPlan([], settings, today)).toEqual({ promote: [], items: [] })
  })

  it('promotes up to queue size', () => {
    const ms = [
      ...Array.from({ length: 12 }, (_, i) => learning(i + 1)),
      meaning({ id: 101, createdAt: '2026-10-05T00:00:00Z' }),
      meaning({ id: 102, createdAt: '2026-10-01T00:00:00Z' }),
      meaning({ id: 103, createdAt: '2026-10-03T00:00:00Z' }),
      meaning({ id: 104, createdAt: '2026-10-04T00:00:00Z' }),
      meaning({ id: 105, createdAt: '2026-10-02T00:00:00Z' }),
    ]
    expect(buildDailyPlan(ms, settings, today).promote).toEqual([102, 105, 103])
  })

  it('learn next goes first', () => {
    const ms = [
      meaning({ id: 1, createdAt: '2026-10-01T00:00:00Z' }),
      meaning({ id: 2, createdAt: '2026-10-02T00:00:00Z', progress: { learnNextAt: '2026-10-10T00:00:00Z' } }),
      meaning({ id: 3, createdAt: '2026-10-03T00:00:00Z' }),
      meaning({ id: 4, createdAt: '2026-10-04T00:00:00Z', progress: { learnNextAt: '2026-10-12T00:00:00Z' } }),
      meaning({ id: 5, createdAt: '2026-10-05T00:00:00Z' }),
    ]
    const s = { dailyLearning: 10, queueSize: 2 }
    expect(buildDailyPlan(ms, s, today).promote).toEqual([4, 2])
    expect(buildDailyPlan(ms, { ...s, queueSize: 1 }, today).promote).toEqual([4])
  })

  it('review cap', () => {
    const ms = [
      ...Array.from({ length: 35 }, (_, i) =>
        due(i + 1, `2026-09-${String(i < 30 ? 1 + (i % 28) : 1).padStart(2, '0')}`),
      ),
      due(200, '2026-10-18'),
    ]
    const items = buildDailyPlan(ms, settings, today).items
    expect(items).toHaveLength(30)
    expect(items.every((i) => i.kind === 'review')).toBe(true)
    expect(items.some((i) => i.meaningId === 200)).toBe(false)
    const sorted = [...ms]
      .filter((m) => m.id !== 200)
      .sort((a, b) => a.progress.dueDate!.localeCompare(b.progress.dueDate!) || a.id - b.id)
      .slice(0, 30)
      .map((m) => m.id)
    expect(items.map((i) => i.meaningId).sort((a, b) => a - b)).toEqual(sorted.sort((a, b) => a - b))
  })

  it("reviews before learning, all review mode 'write'", () => {
    const ms = [learning(1), due(2, '2026-10-10'), due(3, '2026-10-17', { stage: 'known' })]
    const items = buildDailyPlan(ms, settings, today).items
    expect(items.map((i) => i.kind)).toEqual(['review', 'review', 'learning'])
    expect(items.filter((i) => i.kind === 'review').every((i) => i.mode === 'write')).toBe(true)
  })

  it('intro always included', () => {
    const ms = [
      ...Array.from({ length: 15 }, (_, i) => learning(i + 1)),
      meaning({ id: 101, createdAt: '2026-10-01T00:00:00Z' }),
      meaning({ id: 102, createdAt: '2026-10-02T00:00:00Z' }),
      meaning({ id: 103, createdAt: '2026-10-03T00:00:00Z' }),
    ]
    const plan = buildDailyPlan(ms, { dailyLearning: 10, queueSize: 18 }, today)
    expect(plan.promote).toEqual([101, 102, 103])
    const intros = plan.items.filter((i) => i.kind === 'intro')
    expect(intros.map((i) => i.meaningId).sort()).toEqual([101, 102, 103])
    expect(intros.every((i) => i.mode === 'choose')).toBe(true)
    expect(plan.items).toHaveLength(10)
  })

  it('rotation', () => {
    const ms = Array.from({ length: 15 }, (_, i) =>
      learning(i + 1, { lastAskedDate: i < 10 ? '2026-10-16' : '2026-10-15' }),
    )
    const ids = buildDailyPlan(ms, settings, today).items.map((i) => i.meaningId)
    expect(ids).toHaveLength(10)
    for (const id of [11, 12, 13, 14, 15]) expect(ids).toContain(id)
  })

  it('level picks mode', () => {
    const ms = [learning(1, { level: 1 }), learning(2, { level: 2 }), learning(3), learning(4)]
    const items = buildDailyPlan(ms, settings, today).items
    expect(items.find((i) => i.meaningId === 1)!.mode).toBe('choose')
    expect(items.find((i) => i.meaningId === 2)!.mode).toBe('write')
  })

  it('fewer than 4 words → choose becomes write', () => {
    const ms = [learning(1), learning(2), learning(3, { level: 2 })]
    const items = buildDailyPlan(ms, settings, today).items
    expect(items.every((i) => i.mode === 'write')).toBe(true)
  })

  it('no same-word adjacency', () => {
    const ms = [
      meaning({ id: 1, wordId: 10, progress: { stage: 'review', dueDate: '2026-10-01' } }),
      meaning({ id: 2, wordId: 10, progress: { stage: 'review', dueDate: '2026-10-02' } }),
      meaning({ id: 3, wordId: 11, progress: { stage: 'review', dueDate: '2026-10-03' } }),
    ]
    const items = buildDailyPlan(ms, settings, today).items
    expect(items).toHaveLength(3)
    for (let i = 1; i < items.length; i++) expect(items[i].wordId).not.toBe(items[i - 1].wordId)
  })

  it('adjacency impossible', () => {
    const ms = [
      meaning({ id: 1, wordId: 10, progress: { stage: 'review', dueDate: '2026-10-01' } }),
      meaning({ id: 2, wordId: 10, progress: { stage: 'review', dueDate: '2026-10-02' } }),
    ]
    expect(buildDailyPlan(ms, settings, today).items.map((i) => i.meaningId)).toEqual([1, 2])
  })

  it('promote is not reflected as mutation', () => {
    const ms = [meaning({ id: 1 }), meaning({ id: 2 })]
    const plan = buildDailyPlan(ms, settings, today)
    expect(plan.promote).toEqual([1, 2])
    expect(ms.every((m) => m.progress.stage === 'new')).toBe(true)
    expect(ms.every((m) => m.progress.enteredLearningDate === null)).toBe(true)
  })
})
