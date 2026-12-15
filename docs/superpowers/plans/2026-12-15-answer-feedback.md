# GLOSS-003 — Answer feedback

**Goal** Give learners the full meaning, one original sentence and their mistake after a Choose or Write answer in daily sessions and free practice.

**Design** [Approved option 1](../specs/2026-12-15-answer-feedback-design.md)

**Constraints** Keep front content, prompt odds, RNG calls, flashcards, hints, grading, retry IDs, storage and API unchanged. Keep display data local to one attempt. Use Vue text interpolation. Work on development. For each task run the focused command before and after implementation, then run `npm test` (all unit and worker tests pass) and `npm run typecheck` (exit 0) before committing with a model trailer.

**Review focus** Check a narrow phone layout with long unbroken input and several inline hints during the flip. Confirm the action bar remains reachable. Check that a server refresh cannot replace the prompted sentence with another example.

## 1. Preserve the source index

- In `tests/shared/rules/prompt.test.ts` add “keeps the original index after filtering examples”. Skip an unusable first sentence and pick between two identical blanked strings with different original forms. Assert the correct original index for each draw. Update exact variant expectations and the fixture in `tests/app/cards.test.ts`.
- Run `npm test -- tests/shared/rules/prompt.test.ts tests/app/cards.test.ts`. Expect missing indices first, then both files pass.
- In `src/shared/rules/prompt.ts` add required numeric `exampleIndex` to the example branch of PromptVariant. Use the existing forEach index before filtering. Keep text blanked.
- Commit `feat(rules): preserve the source index of example prompts`.

## 2. Carry feedback context through both flows

- In `tests/app/cards.test.ts` add “emits the original sentence only on submission” for Choose, Write and give-up. Assert exact capitalization and alternate form, first sentence for other prompts, null when absent and no extra visible front content. In `tests/app/SessionView.test.ts` add “posts only answer fields on submission and retry” using exact request equality for both modes.
- Run `npm test -- tests/app/cards.test.ts tests/app/SessionView.test.ts`. Expect missing sentence first, then both files pass.
- Create `src/app/components/cards/answer.ts` with a shared discriminated CardAnswer type preserving existing fields plus `example: string | null`. Resolve the index against the original examples at card setup, defaulting to index zero for other prompts. In sibling ChooseCard.vue and WriteCard.vue emit the sentence on every answer.
- In `src/app/views/SessionView.vue` and `src/app/views/PracticeView.vue` replace duplicate payload types. Save example and submitted text in feedback for graded and ungraded cards. Use rawAnswer or the chosen word's text by ID. Exclude local and example from AnswerInput. Keep the submission across reconciliation regardless of the initial grade.
- Commit `feat(app): retain the original sentence and submission for feedback`.

## 3. Render and verify the card back

- In `tests/app/CardFeedback.test.ts` add “shows the definition and original sentence for every grade” and “shows a nonempty submission only on Almost or Wrong”. Cover visible bracketed hints, missing examples, correction, note and progress. In `tests/app/PracticeView.test.ts` cover a wrong choice and a non-first example. In `tests/app/SessionView.test.ts` cover a typo, give-up, server grade changes, another-word retry and advancing with no stale text. Assert against the back since the front remains mounted.
- Run `npm test -- tests/app/CardFeedback.test.ts tests/app/PracticeView.test.ts tests/app/SessionView.test.ts`. Expect missing back content first, then all three files pass.
- Pass description from current.meaning, example and submitted text from both views to `src/app/components/cards/CardFeedback.vue`. Render the mistake under the result and the definition and optional sentence under the word. Wrap long text. Preserve speech, note and progress. Clarify front blanking and back content in PRODUCT_SPEC.md §§3–4.
- Commit `feat(app): show the full meaning and mistake after answering`.

## Finish

Run /verify in order (npm test, npm run typecheck, npm run build), check the layout in local preview and request gloss-reviewer on the feature range. Address critical and important findings test first, repeat checks and record results and remaining minor issues.
