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

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}
const settings = { dailyLearning: 10, queueSize: 15 }

describe('stale refresh guards', () => {
  it('upsert during a load survives the stale response', async () => {
    const d = deferred<{ words: ReturnType<typeof word>[]; settings: typeof settings }>()
    const p = loadWords({ getBootstrap: () => d.promise } as never)
    upsertWord(word(9, 'new'))
    d.resolve({ words: [word(1, 'old')], settings })
    await p
    expect(names()).toEqual(['new'])
  })

  it('remove during a load is not undone', async () => {
    wordsState.words = [word(1, 'a'), word(2, 'b')]
    wordsState.status = 'ready'
    const d = deferred<{ words: ReturnType<typeof word>[]; settings: typeof settings }>()
    const p = loadWords({ getBootstrap: () => d.promise } as never)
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
