import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../src/app/api'
import { loadWords, removeWord, sortWords, startVisibilityRefresh, upsertWord, wordsState } from '../../src/app/store/words'
import { word } from './fixtures'

beforeEach(() => {
  wordsState.words = []
  wordsState.settings = null
  wordsState.status = 'idle'
  wordsState.error = null
})

const names = () => wordsState.words.map((w) => w.text)

describe('words store', () => {
  it('loadWords fills state sorted', async () => {
    const api = {
      getBootstrap: async () => ({
        words: [word(1, 'zebra'), word(2, 'apple'), word(3, 'Bank')],
        settings: { dailyLearning: 10, queueSize: 15 },
      }),
    }
    await loadWords(api as never)
    expect(wordsState.status).toBe('ready')
    expect(names()).toEqual(['apple', 'Bank', 'zebra'])
    expect(wordsState.settings).toEqual({ dailyLearning: 10, queueSize: 15 })
  })

  it('loadWords failure sets error', async () => {
    const api = {
      getBootstrap: async () => {
        throw new ApiError('network')
      },
    }
    await loadWords(api as never)
    expect(wordsState.status).toBe('error')
    expect(wordsState.error?.kind).toBe('network')
  })

  it('upsertWord replaces by id and keeps sort', () => {
    wordsState.words = sortWords([word(1, 'apple'), word(2, 'zebra')])
    upsertWord(word(1, 'yak'))
    expect(names()).toEqual(['yak', 'zebra'])
    upsertWord(word(3, 'mango'))
    expect(names()).toEqual(['mango', 'yak', 'zebra'])
  })

  it('removeWord removes', () => {
    wordsState.words = [word(1, 'apple'), word(2, 'zebra')]
    removeWord(1)
    expect(names()).toEqual(['zebra'])
  })
})

describe('startVisibilityRefresh', () => {
  function fakeDoc(state: string) {
    const doc = new EventTarget() as EventTarget & { visibilityState: string }
    doc.visibilityState = state
    return doc
  }

  it('loads when visible, not when hidden, not after unsubscribe', () => {
    const doc = fakeDoc('visible')
    const load = vi.fn(async () => {})
    const stop = startVisibilityRefresh(doc as unknown as Document, load)
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(load).toHaveBeenCalledTimes(1)
    doc.visibilityState = 'hidden'
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(load).toHaveBeenCalledTimes(1)
    doc.visibilityState = 'visible'
    stop()
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(load).toHaveBeenCalledTimes(1)
  })
})
