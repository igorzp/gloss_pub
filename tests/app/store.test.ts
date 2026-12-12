import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../src/app/api'
import { loadWords, removeWord, setSettings, sortWords, startVisibilityRefresh, upsertMeaning, upsertWord, wordsState } from '../../src/app/store/words'
import { meaning, word } from './fixtures'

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
        settings: { dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: false },
      }),
    }
    await loadWords(api as never)
    expect(wordsState.status).toBe('ready')
    expect(names()).toEqual(['apple', 'Bank', 'zebra'])
    expect(wordsState.settings).toEqual({ dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: false })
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

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}
const settings = { dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: false }

describe('stale refresh guards', () => {
  it('upsert during a load survives the stale response', async () => {
    const d = deferred<{ words: ReturnType<typeof word>[]; settings: typeof settings }>()
    let n = 0
    const p = loadWords({
      getBootstrap: () => (++n === 1 ? d.promise : Promise.resolve({ words: [word(1, 'old'), word(9, 'new')], settings })),
    } as never)
    upsertWord(word(9, 'new'))
    d.resolve({ words: [word(1, 'old')], settings })
    await p
    expect(names()).toEqual(['new', 'old'])
  })

  it('remove during a load is not undone', async () => {
    wordsState.words = [word(1, 'a'), word(2, 'b')]
    wordsState.status = 'ready'
    const d = deferred<{ words: ReturnType<typeof word>[]; settings: typeof settings }>()
    let n = 0
    const p = loadWords({
      getBootstrap: () => (++n === 1 ? d.promise : Promise.resolve({ words: [word(2, 'b')], settings })),
    } as never)
    removeWord(1)
    d.resolve({ words: [word(1, 'a'), word(2, 'b')], settings })
    await p
    expect(names()).toEqual(['b'])
  })

  it('the newest load wins even if it resolves first', async () => {
    const a = deferred<{ words: ReturnType<typeof word>[]; settings: typeof settings }>()
    const b = deferred<{ words: ReturnType<typeof word>[]; settings: typeof settings }>()
    const pa = loadWords({ getBootstrap: () => a.promise } as never)
    const pb = loadWords({ getBootstrap: () => b.promise } as never)
    b.resolve({ words: [word(2, 'B')], settings })
    await pb
    a.resolve({ words: [word(1, 'A')], settings })
    await pa
    expect(names()).toEqual(['B'])
    expect(wordsState.status).toBe('ready')
  })

  it('failed background refresh keeps ready status and words', async () => {
    await loadWords({ getBootstrap: async () => ({ words: [word(1, 'a')], settings }) } as never)
    await loadWords({ getBootstrap: async () => { throw new ApiError('network') } } as never)
    expect(wordsState.status).toBe('ready')
    expect(names()).toEqual(['a'])
    expect(wordsState.error?.kind).toBe('network')
    await loadWords({ getBootstrap: async () => ({ words: [word(1, 'a')], settings }) } as never)
    expect(wordsState.error).toBeNull()
  })

  it('non-ApiError is rethrown and status restored', async () => {
    const boom = new Error('bug')
    await expect(loadWords({ getBootstrap: async () => { throw boom } } as never)).rejects.toBe(boom)
    expect(wordsState.status).toBe('idle')
  })
})

describe('setSettings', () => {
  it('saved settings survive a stale in-flight bootstrap', async () => {
    let resolveStale!: (v: { words: never[]; settings: { dailyLearning: number; queueSize: number; shuffleSession: boolean; varyPrompt: boolean } }) => void
    const stale = new Promise<{ words: never[]; settings: { dailyLearning: number; queueSize: number; shuffleSession: boolean; varyPrompt: boolean } }>((r) => { resolveStale = r })
    const getBootstrap = vi
      .fn()
      .mockReturnValueOnce(stale)
      .mockResolvedValue({ words: [], settings: { dailyLearning: 5, queueSize: 8, shuffleSession: false, varyPrompt: false } })
    const p = loadWords({ getBootstrap })
    setSettings({ dailyLearning: 5, queueSize: 8, shuffleSession: false, varyPrompt: false })
    resolveStale({ words: [], settings: { dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: false } })
    await p
    expect(wordsState.settings).toEqual({ dailyLearning: 5, queueSize: 8, shuffleSession: false, varyPrompt: false })
    expect(getBootstrap).toHaveBeenCalledTimes(2)
  })
})

describe('discarded loads are re-run', () => {
  type R = { words: ReturnType<typeof word>[]; settings: typeof settings }

  it('first load discarded by a mutation re-runs and ends ready', async () => {
    const d = deferred<R>()
    let calls = 0
    const api = {
      getBootstrap: () => (++calls === 1 ? d.promise : Promise.resolve({ words: [word(1, 'old'), word(9, 'new')], settings })),
    }
    const p = loadWords(api as never)
    upsertWord(word(9, 'new'))
    d.resolve({ words: [word(1, 'old')], settings })
    await p
    expect(calls).toBe(2)
    expect(wordsState.status).toBe('ready')
    expect(wordsState.settings).toEqual(settings)
    expect(names()).toEqual(['new', 'old'])
  })

  it('overlapping loads plus a mutation end ready', async () => {
    const a = deferred<R>()
    const b = deferred<R>()
    const pa = loadWords({ getBootstrap: () => a.promise } as never)
    const pb = loadWords({
      getBootstrap: (() => {
        let n = 0
        return () => (++n === 1 ? b.promise : Promise.resolve({ words: [word(2, 'B')], settings }))
      })(),
    } as never)
    upsertWord(word(5, 'mid'))
    a.resolve({ words: [word(1, 'A')], settings })
    b.resolve({ words: [word(2, 'B')], settings })
    await Promise.all([pa, pb])
    expect(wordsState.status).toBe('ready')
    expect(names()).toEqual(['B'])
  })

  it('non-ApiError from a superseded load never leaves status loading', async () => {
    const a = deferred<R>()
    const b = deferred<R>()
    const boom = new Error('bug')
    const pa = loadWords({ getBootstrap: () => a.promise } as never)
    const pb = loadWords({ getBootstrap: () => b.promise } as never)
    a.promise.catch(() => {})
    const ra = expect(pa).rejects.toBe(boom)
    a.reject(boom)
    await ra
    b.resolve({ words: [word(2, 'B')], settings })
    await pb
    expect(wordsState.status).toBe('ready')
  })

  it('non-ApiError from the newest load restores status', async () => {
    await expect(loadWords({ getBootstrap: async () => { throw new Error('x') } } as never)).rejects.toThrow('x')
    expect(wordsState.status).toBe('idle')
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

describe('upsertMeaning', () => {
  it('replaces the meaning inside its word without discarding an in-flight load', async () => {
    wordsState.words = [word(1, 'bank', [meaning({ id: 5, wordId: 1, description: 'old' }), meaning({ id: 6, wordId: 1 })])]
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const api = {
      getBootstrap: async () => {
        await gate
        return { words: [word(1, 'bank', [meaning({ id: 5, wordId: 1, description: 'server' })])], settings: { dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: false } }
      },
    }
    const p = loadWords(api as never)
    upsertMeaning(meaning({ id: 5, wordId: 1, description: 'new' }))
    expect(wordsState.words[0].meanings.map((m) => m.description)).toEqual(['new', 'd'])
    release()
    await p
    expect(wordsState.words[0].meanings[0].description).toBe('server')
    expect(wordsState.status).toBe('ready')
  })

  it('is a no-op when the word is not in the store', () => {
    wordsState.words = [word(1, 'bank')]
    upsertMeaning(meaning({ id: 9, wordId: 99 }))
    expect(wordsState.words).toHaveLength(1)
    expect(wordsState.words[0].meanings[0].id).toBe(1)
  })
})
