import { getStoredVoice } from './voices'

type VoiceStorage = Pick<Storage, 'getItem'>

function pickVoice(synth: SpeechSynthesis, storage: VoiceStorage | undefined): SpeechSynthesisVoice | undefined {
  const voices = synth.getVoices()
  if (voices.length === 0) return undefined
  const stored = getStoredVoice(storage)
  return (stored ? voices.find((v) => v.voiceURI === stored) : undefined) ?? voices.find((v) => v.default && v.lang.startsWith('en'))
}

export function speak(
  text: string,
  synth: SpeechSynthesis | undefined = globalThis.speechSynthesis,
  storage?: VoiceStorage,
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
    if (synth.speaking || synth.pending) synth.cancel()
    synth.speak(utterance)
    return true
  } catch {
    return false
  }
}
