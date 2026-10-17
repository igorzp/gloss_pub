import { describe, expect, it } from 'vitest'
import { speak } from '../../src/app/speech'

function fakeSynth(voices: Array<{ lang: string; voiceURI?: string }>) {
  const calls: string[] = []
  const spoken: Array<{ text: string; lang: string; voice: unknown }> = []
  const synth = {
    getVoices: () => voices,
    cancel: () => { calls.push('cancel') },
    speak: (u: { text: string; lang: string; voice: unknown }) => { calls.push('speak'); spoken.push(u) },
  }
  return { synth: synth as unknown as SpeechSynthesis, calls, spoken }
}

const store = (data: Record<string, string>) => ({ getItem: (k: string) => data[k] ?? null })

describe('speak', () => {
  const voices = [{ lang: 'ru-RU', voiceURI: 'r' }, { lang: 'en-GB', voiceURI: 'x' }]

  it('cancels then speaks with the first English voice', () => {
    const f = fakeSynth(voices)
    expect(speak('hello', f.synth, store({}))).toBe(true)
    expect(f.calls).toEqual(['cancel', 'speak'])
    expect(f.spoken[0].text).toBe('hello')
    expect(f.spoken[0].lang).toBe('en-US')
    expect(f.spoken[0].voice).toBe(voices[1])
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
    expect(f.spoken[0].voice).toBe(voices[1])
  })
})
