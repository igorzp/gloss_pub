import { describe, expect, it, vi } from 'vitest'
import { englishVoices, getStoredVoice, onVoicesChanged, setStoredVoice } from '../../src/app/voices'

const v = (name: string, lang: string) => ({ name, lang, voiceURI: name }) as SpeechSynthesisVoice

describe('voices', () => {
  it('lists English voices sorted by name', () => {
    const synth = { getVoices: () => [v('Z', 'ru-RU'), v('B', 'en-GB'), v('A', 'en-US')] } as unknown as SpeechSynthesis
    expect(englishVoices(synth).map((x) => x.name)).toEqual(['A', 'B'])
  })

  it('returns [] when speech is unavailable', () => {
    expect(englishVoices(undefined)).toEqual([])
  })

  it('subscribes to voiceschanged and unsubscribes', () => {
    const target = new EventTarget()
    const synth = Object.assign(target, { getVoices: () => [] }) as unknown as SpeechSynthesis
    const cb = vi.fn()
    const off = onVoicesChanged(cb, synth)
    target.dispatchEvent(new Event('voiceschanged'))
    expect(cb).toHaveBeenCalledTimes(1)
    off()
    target.dispatchEvent(new Event('voiceschanged'))
    expect(cb).toHaveBeenCalledTimes(1)
  })

  it('onVoicesChanged is a no-op when unavailable', () => {
    expect(() => onVoicesChanged(() => {}, undefined)()).not.toThrow()
  })

  it('round-trips the stored voice and removes it on null', () => {
    const data: Record<string, string> = {}
    const storage = {
      getItem: (k: string) => data[k] ?? null,
      setItem: (k: string, val: string) => { data[k] = val },
      removeItem: (k: string) => { delete data[k] },
    }
    expect(getStoredVoice(storage)).toBeNull()
    setStoredVoice('uri-1', storage)
    expect(data['gloss:voice']).toBe('uri-1')
    expect(getStoredVoice(storage)).toBe('uri-1')
    setStoredVoice(null, storage)
    expect('gloss:voice' in data).toBe(false)
    expect(getStoredVoice(storage)).toBeNull()
  })

  it('does not throw with a throwing storage', () => {
    const bad = {
      getItem: () => { throw new Error('no') },
      setItem: () => { throw new Error('no') },
      removeItem: () => { throw new Error('no') },
    }
    expect(getStoredVoice(bad)).toBeNull()
    expect(() => setStoredVoice('x', bad)).not.toThrow()
    expect(() => setStoredVoice(null, bad)).not.toThrow()
  })
})
