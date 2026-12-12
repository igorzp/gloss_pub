import type { Meaning } from '../types'
import { blankExamples } from './blank'
import { translationHints } from './hints'

export type PromptVariant =
  | { kind: 'description' }
  | { kind: 'example'; text: string }
  | { kind: 'translation'; hints: string[] }

/**
 * Every prompt a Choose or Write card can show for a meaning, description first.
 * An example is usable only if blanking actually removed the word from it; otherwise it would show the answer.
 */
export function promptVariants(meaning: Meaning, forms: string[]): PromptVariant[] {
  const out: PromptVariant[] = [{ kind: 'description' }]
  const blanked = blankExamples(meaning.examples, forms)
  blanked.forEach((text, i) => {
    if (text !== meaning.examples[i]) out.push({ kind: 'example', text })
  })
  const hints = translationHints(meaning.description)
    .map((h) => h.trim())
    .filter((h) => h !== '')
  if (hints.length) out.push({ kind: 'translation', hints })
  return out
}

const pickIndex = (n: number, rng: () => number) => Math.min(n - 1, Math.floor(rng() * n))

/** Picks a kind uniformly among those available, then an example uniformly if the kind is example. */
export function pickPrompt(meaning: Meaning, forms: string[], rng: () => number): PromptVariant {
  const variants = promptVariants(meaning, forms)
  const kinds = [...new Set(variants.map((v) => v.kind))]
  const kind = kinds[pickIndex(kinds.length, rng)]
  const ofKind = variants.filter((v) => v.kind === kind)
  return ofKind.length === 1 ? ofKind[0] : ofKind[pickIndex(ofKind.length, rng)]
}
