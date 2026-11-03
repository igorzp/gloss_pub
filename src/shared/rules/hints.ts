export type DescriptionSegment = { kind: 'text' | 'hint'; text: string }

const HINT_RE = /\[([^[\]]+)\]/g

export function splitDescription(desc: string): DescriptionSegment[] {
  const segments: DescriptionSegment[] = []
  let last = 0
  for (const m of desc.matchAll(HINT_RE)) {
    if (m.index > last) segments.push({ kind: 'text', text: desc.slice(last, m.index) })
    segments.push({ kind: 'hint', text: m[1] })
    last = m.index + m[0].length
  }
  if (last < desc.length) segments.push({ kind: 'text', text: desc.slice(last) })
  return segments
}

export function translationHints(desc: string): string[] {
  return splitDescription(desc)
    .filter((s) => s.kind === 'hint')
    .map((s) => s.text)
}

export function stripHints(desc: string): string {
  return splitDescription(desc)
    .filter((s) => s.kind === 'text')
    .map((s) => s.text)
    .join('')
    .replace(/ {2,}/g, ' ')
    .trim()
}

export function writeHints(
  word: string,
  desc: string,
): { firstLetter: string; lengthPattern: string; letterCount: number; translation: string | null } {
  const chars = Array.from(word)
  const lengthPattern = chars
    .map((c, i) => (i === 0 ? c : /\p{L}/u.test(c) ? '_' : c))
    .join(' ')
  const hints = translationHints(desc)
  return {
    firstLetter: chars[0] ?? '',
    lengthPattern,
    letterCount: chars.filter((c) => /\p{L}/u.test(c)).length,
    translation: hints.length ? hints.join(', ') : null,
  }
}
