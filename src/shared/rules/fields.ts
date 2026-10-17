/** Comma-separated also-accept text → trimmed, non-empty forms. */
export function parseAlsoAccept(text: string): string[] {
  return text
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '')
}

/** One example per line (\n or \r\n) → trimmed, non-empty examples. */
export function parseExamples(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s !== '')
}
