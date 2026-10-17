import { canChoose, chooseOptions } from '../../../src/shared/rules/choose'
import { CHOOSE_OPTION_COUNT } from '../../../src/shared/rules/constants'
import { meaning, word } from '../factories'

function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

const nouns = (n: number) =>
  Array.from({ length: n }, (_, i) => word(`noun${i}`, [meaning({ partOfSpeech: 'noun' })]))
const verbs = (n: number) =>
  Array.from({ length: n }, (_, i) => word(`verb${i}`, [meaning({ partOfSpeech: 'verb' })]))

describe('canChoose', () => {
  it('needs at least 4 words', () => {
    expect(canChoose(nouns(3))).toBe(false)
    expect(canChoose(nouns(4))).toBe(true)
  })
  it('uses CHOOSE_OPTION_COUNT = 4', () => {
    expect(CHOOSE_OPTION_COUNT).toBe(4)
    expect(canChoose(nouns(CHOOSE_OPTION_COUNT - 1))).toBe(false)
  })
})

describe('chooseOptions', () => {
  it('returns null with 3 words', () => {
    const words = nouns(3)
    expect(chooseOptions(words[0].meanings[0], words, lcg(1))).toBeNull()
  })

  it('prefers same part of speech distractors', () => {
    const words = [...nouns(5), ...verbs(5)]
    const target = words[0].meanings[0]
    const result = chooseOptions(target, words, lcg(7))!
    expect(result).toHaveLength(4)
    expect(new Set(result.map((w) => w.id)).size).toBe(4)
    expect(result.map((w) => w.id)).toContain(target.wordId)
    for (const w of result) expect(w.meanings[0].partOfSpeech).toBe('noun')
  })

  it('includes a multi-meaning word exactly once', () => {
    const bank = word('bank', [meaning({ partOfSpeech: 'noun' }), meaning({ partOfSpeech: 'noun' })])
    const words = [bank, ...nouns(3)]
    const result = chooseOptions(bank.meanings[1], words, lcg(3))!
    expect(result.filter((w) => w.id === bank.id)).toHaveLength(1)
    expect(result).toHaveLength(4)
  })

  it('fills from other parts of speech when few match', () => {
    const words = [...nouns(2), ...verbs(5)]
    const target = words[0].meanings[0]
    const result = chooseOptions(target, words, lcg(11))!
    const others = result.filter((w) => w.id !== target.wordId)
    expect(others.filter((w) => w.meanings[0].partOfSpeech === 'noun')).toHaveLength(1)
    expect(others.filter((w) => w.meanings[0].partOfSpeech === 'verb')).toHaveLength(2)
  })

  it('is deterministic per seed and varies the correct position', () => {
    const words = nouns(8)
    const target = words[0].meanings[0]
    const a = chooseOptions(target, words, lcg(42))!.map((w) => w.id)
    const b = chooseOptions(target, words, lcg(42))!.map((w) => w.id)
    expect(a).toEqual(b)
    const positions = new Set<number>()
    for (let seed = 1; seed <= 50; seed++) {
      const r = chooseOptions(target, words, lcg(seed * 7919))!
      positions.add(r.findIndex((w) => w.id === target.wordId))
    }
    expect([...positions].sort()).toEqual([0, 1, 2, 3])
  })
})
