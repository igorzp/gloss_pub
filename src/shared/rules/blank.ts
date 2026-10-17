import { BLANK } from './constants'

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function blankExamples(examples: string[], forms: string[]): string[] {
  const usable = forms
    .filter((f) => f.trim() !== '')
    .sort((a, b) => b.length - a.length)
  if (usable.length === 0) return [...examples]
  const re = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${usable.map(escapeRe).join('|')})(?![\\p{L}\\p{N}])`,
    'giu',
  )
  return examples.map((e) => e.replace(re, BLANK))
}
