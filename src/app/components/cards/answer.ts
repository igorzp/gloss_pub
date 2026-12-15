import type { CheckResult } from '../../../shared/rules/check'
import type { PromptKind, PromptVariant } from '../../../shared/rules/prompt'
import type { AnswerResult, Meaning, Word } from '../../../shared/types'

export type CardAnswer = { promptKind: PromptKind; usedHint: boolean; example: string | null } & (
  | { mode: 'choose'; chosenWordId: number; local: AnswerResult }
  | { mode: 'write'; rawAnswer: string; local: Exclude<CheckResult, { kind: 'another-word' }> }
)

export function feedbackExample(meaning: Meaning, variant: PromptVariant): string | null {
  return meaning.examples[variant.kind === 'example' ? variant.exampleIndex : 0] ?? null
}

export function answerFeedback(answer: CardAnswer, words: Word[]) {
  return {
    result: answer.mode === 'choose' ? answer.local : answer.local.kind,
    usedHint: answer.usedHint,
    almostForm: answer.mode === 'write' && answer.local.kind === 'almost' ? answer.local.expected : null,
    example: answer.example,
    submitted: answer.mode === 'write' ? answer.rawAnswer : words.find((w) => w.id === answer.chosenWordId)?.text ?? '',
  }
}
