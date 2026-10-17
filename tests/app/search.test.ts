import { describe, expect, it } from 'vitest'
import { searchWords } from '../../src/app/search'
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
