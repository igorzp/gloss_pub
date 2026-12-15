import { describe, expect, it } from 'vitest'
import { buildQueue, meaningNote, requeueWrong } from '../../src/app/session/queue'
import type { TodayItem } from '../../src/shared/api'
import { meaning, word } from './fixtures'

const item = (position: number, meaningId: number, wordId: number, kind: TodayItem['kind'], mode: TodayItem['mode'], answered = false): TodayItem =>
  ({ position, meaningId, wordId, kind, mode, answered })

const five = () => [1, 2, 3, 4, 5].map((i) => word(i, `w${i}`, [meaning({ id: i, wordId: i })]))

describe('buildQueue', () => {
  const items = [item(1, 1, 1, 'intro', 'choose'), item(2, 2, 2, 'learning', 'choose'), item(3, 3, 3, 'review', 'write')]

  it('expands intro into flashcard + choose', () => {
    const q = buildQueue(items, five())
    expect(q.map((c) => c.step)).toEqual(['flashcard', 'choose', 'choose', 'write'])
    expect(q.map((c) => c.graded)).toEqual([false, true, true, true])
    expect(q.every((c) => !c.practice)).toBe(true)
    expect(new Set(q.map((c) => c.key)).size).toBe(q.length)
  })

  it('turns choose into write with fewer than 4 words', () => {
    const q = buildQueue(items, five().slice(0, 3))
    expect(q.map((c) => c.step)).toEqual(['flashcard', 'write', 'write', 'write'])
  })

  it('skips answered items and items whose meaning is gone', () => {
    const q = buildQueue([item(1, 1, 1, 'review', 'write', true), item(2, 2, 2, 'review', 'write'), item(3, 99, 9, 'review', 'write')], five())
    expect(q.map((c) => c.meaningId)).toEqual([2])
  })

  it('orders by position', () => {
    const q = buildQueue([item(2, 2, 2, 'review', 'write'), item(1, 1, 1, 'review', 'write')], five())
    expect(q.map((c) => c.meaningId)).toEqual([1, 2])
  })
})

describe('requeueWrong', () => {
  it('appends a practice card for a graded card, not mutating', () => {
    const q = buildQueue([item(1, 1, 1, 'review', 'write')], five())
    const out = requeueWrong(q, q[0])
    expect(out).not.toBe(q)
    expect(q).toHaveLength(1)
    expect(out).toHaveLength(2)
    expect(out[1]).toEqual({ ...q[0], key: q[0].key + ':practice', graded: false, practice: true })
  })

  it('does not place the practice card next to the same word when another position exists', () => {
    const ws = [
      word(1, 'w1', [meaning({ id: 1, wordId: 1 }), meaning({ id: 4, wordId: 1 })]),
      ...[2, 3].map((i) => word(i, `w${i}`, [meaning({ id: i, wordId: i })])),
    ]
    const q = buildQueue(
      [item(1, 1, 1, 'review', 'write'), item(2, 2, 2, 'review', 'write'), item(3, 3, 3, 'review', 'write'), item(4, 4, 1, 'review', 'write')],
      ws,
    )
    const out = requeueWrong(q, q[0])
    expect(out).toHaveLength(5)
    const i = out.findIndex((c) => c.practice)
    expect(i).toBeGreaterThanOrEqual(2)
    expect(out[i - 1].wordId).not.toBe(1)
    expect(out[i + 1]?.wordId).not.toBe(1)
    expect(out.map((c) => c.meaningId)).toEqual([1, 2, 1, 3, 4])
  })

  it('appends at the end when the end is not next to the same word', () => {
    const q = buildQueue([item(1, 1, 1, 'review', 'write'), item(2, 2, 2, 'review', 'write'), item(3, 3, 3, 'review', 'write')], five())
    const out = requeueWrong(q, q[1])
    expect(out.map((c) => c.meaningId)).toEqual([1, 2, 3, 2])
    expect(out[3].practice).toBe(true)
  })

  it('goes at the end when nothing else is left', () => {
    const q = buildQueue([item(1, 1, 1, 'intro', 'choose')], five())
    const out = requeueWrong(q, q[1])
    expect(out.map((c) => c.step)).toEqual(['flashcard', 'choose', 'choose'])
    expect(out[2].practice).toBe(true)
  })

  it('picks the latest valid slot when the end is next to the same word', () => {
    const ws = [
      word(1, 'w1', [meaning({ id: 1, wordId: 1 }), meaning({ id: 6, wordId: 1 })]),
      ...[2, 3, 4, 5].map((i) => word(i, `w${i}`, [meaning({ id: i, wordId: i })])),
    ]
    const q = buildQueue(
      [item(1, 1, 1, 'review', 'write'), ...[2, 3, 4, 5].map((i) => item(i, i, i, 'review', 'write')), item(6, 6, 1, 'review', 'write')],
      ws,
    )
    const out = requeueWrong(q, q[0])
    expect(out.map((c) => c.meaningId)).toEqual([1, 2, 3, 4, 1, 5, 6])
    expect(out[4].practice).toBe(true)
  })

  it('returns the queue unchanged for a practice card', () => {
    const q = buildQueue([item(1, 1, 1, 'review', 'write')], five())
    const out = requeueWrong(q, q[0])
    expect(requeueWrong(out, out[1])).toBe(out)
  })
})

describe('meaningNote', () => {
  const bank = word(1, 'bank', [meaning({ id: 10, wordId: 1, position: 1 }), meaning({ id: 11, wordId: 1, position: 2 })])
  it('describes position among meanings', () => {
    expect(meaningNote(bank, 11)).toBe('bank: 2 of 2 meanings')
    expect(meaningNote(bank, 10)).toBe('bank: 1 of 2 meanings')
  })
  it('is null for a single meaning', () => {
    expect(meaningNote(word(2, 'cat'), 1)).toBeNull()
  })
})

it('only graded cards inherit history, including Choose falling back to Write', () => {
  const intro = { ...item(1, 1, 1, 'intro', 'choose'), previousPromptKind: 'translation' as const }
  for (const words of [five(), five().slice(0, 2)]) {
    const cards = buildQueue([intro], words)
    expect(cards[0].previousPromptKind).toBeUndefined()
    expect(cards[1].previousPromptKind).toBe('translation')
    expect(requeueWrong(cards, cards[1])[2].previousPromptKind).toBeUndefined()
  }
})
