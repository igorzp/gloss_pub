import { BLANK } from './constants'

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Mirror normalizeAnswer: any apostrophe variant matches any other, and any whitespace run matches any other.
export const formPattern = (f: string) =>
  escapeRe(f)
    .replace(/['’‘ʼ′]/g, "['’‘ʼ′]")
    .replace(/\s+/g, '\\s+')

export function blankExamples(examples: string[], forms: string[]): string[] {
  const usable = forms
    .map((f) => f.trim())
    .filter((f) => f !== '')
    .sort((a, b) => b.length - a.length)
  if (usable.length === 0) return [...examples]
  const re = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${usable.map(formPattern).join('|')})(?![\\p{L}\\p{N}])`,
    'giu',
  )
  return examples.map((e) => e.replace(re, BLANK))
}
