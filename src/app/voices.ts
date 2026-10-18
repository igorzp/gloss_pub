const VOICE_KEY = 'gloss:voice'

type ReadStorage = Pick<Storage, 'getItem'>
type WriteStorage = Pick<Storage, 'setItem' | 'removeItem'>

export function englishVoices(synth: SpeechSynthesis | undefined = globalThis.speechSynthesis): SpeechSynthesisVoice[] {
  if (!synth) return []
  try {
    return synth
      .getVoices()
      .filter((v) => v.lang.startsWith('en'))
      .sort((a, b) => a.name.localeCompare(b.name))
  } catch {
    return []
  }
}

export function onVoicesChanged(
  cb: () => void,
  synth: SpeechSynthesis | undefined = globalThis.speechSynthesis,
): () => void {
  if (!synth) return () => {}
  synth.addEventListener('voiceschanged', cb)
  return () => synth.removeEventListener('voiceschanged', cb)
}

function defaultStorage(): Storage | undefined {
  return typeof window !== 'undefined' ? window.localStorage : undefined
}

export function getStoredVoice(storage?: ReadStorage): string | null {
  try {
    return (storage ?? defaultStorage())?.getItem(VOICE_KEY) ?? null
  } catch {
    return null
  }
}

export function setStoredVoice(uri: string | null, storage?: WriteStorage): void {
  try {
    const store = storage ?? defaultStorage()
    if (!store) return
    if (uri) store.setItem(VOICE_KEY, uri)
    else store.removeItem(VOICE_KEY)
  } catch {
    // storage unavailable: the device default is used
  }
}
