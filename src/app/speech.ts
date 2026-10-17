const VOICE_KEY = 'gloss:voice'

type VoiceStorage = Pick<Storage, 'getItem'>

function defaultStorage(): VoiceStorage | undefined {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

function pickVoice(synth: SpeechSynthesis, storage: VoiceStorage | undefined): SpeechSynthesisVoice | undefined {
  const voices = synth.getVoices()
  let stored: string | null = null
  try {
    stored = storage?.getItem(VOICE_KEY) ?? null
  } catch {
    stored = null
  }
  return (stored ? voices.find((v) => v.voiceURI === stored) : undefined) ?? voices.find((v) => v.lang.startsWith('en'))
}

export function speak(
  text: string,
  synth: SpeechSynthesis | undefined = globalThis.speechSynthesis,
  storage: VoiceStorage | undefined = defaultStorage(),
): boolean {
  if (!synth) return false
  try {
    const utterance =
      typeof SpeechSynthesisUtterance === 'function'
        ? new SpeechSynthesisUtterance(text)
        : ({ text } as SpeechSynthesisUtterance)
    utterance.lang = 'en-US'
    const voice = pickVoice(synth, storage)
    if (voice) utterance.voice = voice
    synth.cancel()
    synth.speak(utterance)
    return true
  } catch {
    return false
  }
}
