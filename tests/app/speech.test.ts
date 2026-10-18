import { describe, expect, it, vi } from 'vitest'
import { speak } from '../../src/app/speech'

function fakeSynth(voices: Array<{ lang: string; voiceURI?: string; default?: boolean }>, flags = { speaking: false, pending: false }) {
  const calls: string[] = []
  const spoken: Array<{ text: string; lang: string; voice: unknown }> = []
  const synth = {
    ...flags,
    getVoices: () => voices,
    cancel: () => { calls.push('cancel') },
    speak: (u: { text: string; lang: string; voice: unknown }) => { calls.push('speak'); spoken.push(u) },
  }
  return { synth: synth as unknown as SpeechSynthesis, calls, spoken }
}

const store = (data: Record<string, string>) => ({ getItem: (k: string) => data[k] ?? null })

describe('speak', () => {
  const voices = [{ lang: 'ru-RU', voiceURI: 'r' }, { lang: 'en-GB', voiceURI: 'x' }]

  it('speaks with the default English voice, without cancelling when idle', () => {
    const withDefault = [{ lang: 'ru-RU', voiceURI: 'r', default: true }, { lang: 'en-GB', voiceURI: 'x' }, { lang: 'en-US', voiceURI: 'y', default: true }]
    const f = fakeSynth(withDefault)
    expect(speak('hello', f.synth, store({}))).toBe(true)
    expect(f.calls).toEqual(['speak'])
    expect(f.spoken[0].text).toBe('hello')
    expect(f.spoken[0].lang).toBe('en-US')
    expect(f.spoken[0].voice).toBe(withDefault[2])
  })

  it('leaves the voice unset when no English voice is the device default', () => {
    const f = fakeSynth(voices)
    expect(speak('hello', f.synth, store({}))).toBe(true)
    expect(f.spoken[0].lang).toBe('en-US')
    expect(f.spoken[0].voice).toBeUndefined()
  })

  it('cancels first while speaking or pending', () => {
    const speaking = fakeSynth(voices, { speaking: true, pending: false })
    speak('hi', speaking.synth, store({}))
    expect(speaking.calls).toEqual(['cancel', 'speak'])
    const pending = fakeSynth(voices, { speaking: false, pending: true })
    speak('hi', pending.synth, store({}))
    expect(pending.calls).toEqual(['cancel', 'speak'])
  })

  it('prefers the stored voice', () => {
    const f = fakeSynth(voices)
    speak('hi', f.synth, store({ 'gloss:voice': 'r' }))
    expect(f.spoken[0].voice).toBe(voices[0])
  })

  it('returns false without a synth', () => {
    expect(speak('hi', undefined, store({}))).toBe(false)
  })

  it('still speaks when storage throws', () => {
    const f = fakeSynth(voices)
    const bad = { getItem: () => { throw new Error('denied') } }
    expect(speak('hi', f.synth, bad)).toBe(true)
    expect(f.spoken[0].voice).toBeUndefined()
  })

  it('does not touch storage when there are no voices', () => {
    const f = fakeSynth([])
    const getItem = vi.fn(() => null)
    expect(speak('hi', f.synth, { getItem })).toBe(true)
    expect(f.spoken[0].voice).toBeUndefined()
    expect(getItem).not.toHaveBeenCalled()
  })

  it('falls back to the default English voice when the stored URI matches nothing', () => {
    const withDefault = [{ lang: 'ru-RU', voiceURI: 'r' }, { lang: 'en-GB', voiceURI: 'x', default: true }]
    const f = fakeSynth(withDefault)
    speak('hi', f.synth, store({ 'gloss:voice': 'nope' }))
    expect(f.spoken[0].voice).toBe(withDefault[1])
  })
})
