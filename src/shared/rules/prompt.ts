import type { Meaning, Word } from '../types'
import { blankExamples, formPattern } from './blank'
import { translationHints } from './hints'
import { normalizeAnswer } from './normalize'

export type PromptVariant =
  | { kind: 'description' }
  | { kind: 'example'; text: string; exampleIndex: number }
  | { kind: 'translation'; hints: string[] }

const cleanHints = (desc: string) =>
  translationHints(desc)
    .map((h) => h.trim())
    .filter((h) => h !== '')

/**
 * Every prompt a Choose or Write card can show for a meaning, description first. `words` is the whole list.
 * - An example is usable only if blanking removed the word and no form is left anywhere in it,
 *   even inside a longer word ("Reluctantly", "running"), so the example never shows the answer.
 * - The translation is usable only if no hint is the word itself and no other word shares a hint,
 *   so the prompt has exactly one right answer.
 */
export function promptVariants(meaning: Meaning, forms: string[], words: Word[]): PromptVariant[] {
  const out: PromptVariant[] = [{ kind: 'description' }]

  const usable = forms.map((f) => f.trim()).filter((f) => f !== '')
  // A multi-word form also leaks through its inflected head ("looks after" for "look after").
  const heads = usable
    .filter((f) => /\s/.test(f))
    .map((f) => f.split(/\s+/)[0])
    .filter((h) => Array.from(h).length >= 3)
  const needles = [...usable, ...heads]
  const leak = needles.length ? new RegExp(needles.map(formPattern).join('|'), 'iu') : null
  blankExamples(meaning.examples, forms).forEach((text, i) => {
    if (text !== meaning.examples[i] && !leak?.test(text)) out.push({ kind: 'example', text, exampleIndex: i })
  })

  const hints = cleanHints(meaning.description)
  const norm = (s: string) => normalizeAnswer(s)
  const formSet = new Set(usable.map(norm))
  const otherHints = new Set(
    words
      .filter((w) => w.id !== meaning.wordId)
      .flatMap((w) => w.meanings.flatMap((m) => cleanHints(m.description)))
      .map(norm),
  )
  const unique = hints.every((h) => !formSet.has(norm(h)) && !otherHints.has(norm(h)))
  if (hints.length && unique) out.push({ kind: 'translation', hints })
  return out
}

const pickIndex = (n: number, rng: () => number) => Math.min(n - 1, Math.floor(rng() * n))

export type PromptKind = PromptVariant['kind']

/** Draw uniformly by kind, avoiding the previous kind when possible, then uniformly by example. */
export function pickPrompt(meaning: Meaning, forms: string[], words: Word[], rng: () => number, previousPromptKind?: PromptKind | null): PromptVariant {
  const variants = promptVariants(meaning, forms, words)
  const available = [...new Set(variants.map((v) => v.kind))]
  const kinds = available.length > 1 ? available.filter((k) => k !== previousPromptKind) : available
  const kind = kinds[pickIndex(kinds.length, rng)]
  const ofKind = variants.filter((v) => v.kind === kind)
  return ofKind.length === 1 ? ofKind[0] : ofKind[pickIndex(ofKind.length, rng)]
}
