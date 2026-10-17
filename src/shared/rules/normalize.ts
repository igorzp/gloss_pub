export function normalizeAnswer(raw: string, opts: { stripTo?: boolean } = {}): string {
  let s = raw
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’‘ʼ′]/g, "'")
    .trim()
    .replace(/\s+/g, ' ')
  if (opts.stripTo && s.startsWith('to ')) s = s.slice(3)
  return s
}
