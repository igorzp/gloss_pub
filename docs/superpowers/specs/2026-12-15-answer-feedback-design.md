# GLOSS-003 — Show the full meaning after answering

Owner approved option 1 · 2026-12-15

## Intent

A learner can answer a translation or a blanked sentence without ever seeing the English definition. Give them the definition, a sentence in context and a way to compare a mistake with the answer before moving on.

## Example

A Write prompt shows “She was ______ to leave.” The learner types “reluctent”. The feedback reads

> Almost — it's spelled "reluctant"
>
> Your answer was “reluctent”
>
> **reluctant** 🔊
>
> unwilling and hesitant [неохочий] to do something
>
> *She was reluctant to leave.*

Existing notes and progress follow as applicable.

## Approaches

1. **Restore the prompted sentence** (recommended). Keep the source example index when picking an example. This preserves the exact wording, including alternate forms and capitalization. It requires carrying the selection from the card into feedback.
2. **Always show the first saved example.** This keeps the selection logic unchanged but a learner may never see the sentence they just answered in full.

## Decisions

- Use approach 1 in daily sessions and free practice for Choose and Write, with either prompt setting. For description and translation prompts, show the first saved example. Omit the sentence when none exists.
- Show the current meaning's full description with inline translations visible on Correct, Almost and Wrong. Reading feedback never counts as using a hint.
- Show “Your answer was …” for Almost and Wrong using the submitted text or the chosen word. Omit it for a correct answer or a give-up. Keep the existing spelling correction, speech button, note and progress.
- Keep the selection and submission with the current card only. Follow the server's final grade in daily sessions. Clear feedback on an “another word” retry or when advancing. Keep long text readable on narrow screens.
- The example policy, visible translations and mistake wording are my recommendations.

## Scope and checks

Keep prompts, flashcards, grading, scheduling, storage and API payloads unchanged. Leave spacing and internal Vue prop names to implementation. Update the product spec to clarify when blanking ends. Test a non-first example with an accepted form, translation and description prompts, missing examples, both mistake modes, give-up, grade reconciliation and retry. Verify that the front reveals no extra information.
