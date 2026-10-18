import { describe, expect, it } from 'vitest'
import { searchWords, showAddCard } from '../../src/app/search'
import { meaning, word } from './fixtures'

const words = [
  word(1, 'bank', [meaning({ description: 'edge of a river [берег]' })]),
  word(2, 'cat', [meaning({ description: 'small animal' })]),
]

describe('searchWords', () => {
  it('matches text case-insensitively', () => expect(searchWords(words, 'BAN').map((w) => w.id)).toEqual([1]))
  it('matches hint text', () => expect(searchWords(words, 'берег').map((w) => w.id)).toEqual([1]))
  it('matches description', () => expect(searchWords(words, 'river').map((w) => w.id)).toEqual([1]))
  it('empty query returns all', () => expect(searchWords(words, '  ')).toEqual(words))
  it('no match returns empty', () => expect(searchWords(words, 'zzz')).toEqual([]))
})

describe('showAddCard', () => {
  const list = [word(1, 'bank', [meaning()]), word(2, 'riverbank', [meaning()])]
  it('is false for a blank query', () => {
    expect(showAddCard(list, '')).toBe(false)
    expect(showAddCard(list, '   ')).toBe(false)
  })
  it('is true for an unknown word', () => expect(showAddCard(list, 'serendipity')).toBe(true))
  it('is false for an exact match ignoring case and spaces', () => {
    expect(showAddCard(list, 'Bank ')).toBe(false)
    expect(showAddCard(list, 'BANK')).toBe(false)
  })
  it('is true when only a partial match exists', () =>
    expect(showAddCard([word(2, 'riverbank', [meaning()])], 'bank')).toBe(true))
})
