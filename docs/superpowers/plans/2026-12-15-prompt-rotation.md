# GLOSS-007 — Rotate prompts across study sessions

**Goal** Avoid consecutive daily prompts of the same type for each meaning when possible. Record the displayed type for later analysis.

**Design** [Approved daily rotation](../specs/2026-12-15-prompt-rotation-design.md)

**Constraints** Work on development. Keep eligibility, grading, progress, shuffle, hints and practice behavior intact. Use local D1 only. For each task below, run its focused command first to see the named failure and again after changes to see all selected tests pass. Then run `npm test`, `npm run typecheck` and `npm run build` in order. Expect both Vitest projects to pass and both builds to exit 0. Commit each task with a GPT-6 trailer.

**Review focus** Check a session pinned across midnight and resumed on a second device. Check concurrent vocabulary edits during an “Another word” refresh, especially when the original example index changes. Inspect the local SQLite query plan for an indexed range search without a sort or per-card D1 calls.

## 1. Select among remaining safe types

- In `tests/shared/rules/prompt.test.ts`, add “skips the previous kind only when another is eligible”. Force a repeat with a deterministic RNG. Assert two-type alternation, equal intervals for remaining kinds with three types and multiple examples, uniform example selection with source index, description alone, absent history and a previously eligible translation now shared by another word.
- Run `npm test -- tests/shared/rules/prompt.test.ts`. Expect the previous kind first, then the alternative.
- In `src/shared/rules/prompt.ts` export `PromptKind = PromptVariant['kind']`. Extend `pickPrompt(meaning, forms, words, rng, previousPromptKind?: PromptKind | null)`. Filter distinct kinds after eligibility when more than one exists. Preserve the old draw order without history.
- Commit `feat(rules): avoid repeating the previous eligible prompt type`.

## 2. Persist daily prompt history and return it with plans

- In `tests/worker/session-api.test.ts` add “returns the last daily prompt on start and resume”. Submit both modes across days, including hinted and wrong answers. Replay an ID with a different type and assert the original survives. Check invalid types return 400 before writing and omitted types work. In `tests/worker/session-repositories.test.ts` add “uses only the latest earlier session for this meaning”. Include a sibling meaning, same-day and future answers, and a latest null after an older known kind.
- Run `npm test -- tests/worker/session-api.test.ts tests/worker/session-repositories.test.ts tests/worker/answer-lookups.test.ts`. Expect missing history and accepted invalid input first.
- Following /add-migration, create `migrations/0005_answer_prompt_kind.sql` adding nullable TEXT prompt_kind and an index on answers(meaning_id, local_date). Leave existing rows unknown and existing indexes intact.
- In `src/shared/api.ts` add optional AnswerInput.promptKind and nullable TodayItem.previousPromptKind (allow omission from older responses). In `src/worker/validation.ts` validate the optional three-value enum on both modes. Pass it through `src/worker/services/session.ts` to NewAnswer and insertStmt in `src/worker/repositories/answers.ts`, binding null for omission in the existing batch.
- In `src/worker/repositories/plans.ts` map the latest prompt_kind for the same meaning strictly before the plan date, ordered by local_date descending, limit one. Project it in findByDate, avoiding extra work on findItem during submission. Keep null rows eligible for lookup. Update ARCHITECTURE_SPEC.md §§4–7 with the rule, index, column, response and input contracts.
- After tests run `npx wrangler d1 migrations apply gloss-prod --local`. Expect 0005 applied locally. Commit `feat(worker): record daily prompt types and return previous types with plans`.

## 3. Carry the displayed prompt through daily attempts

- In `tests/app/queue.test.ts` add “only graded cards inherit history” covering intro, Choose fallback to Write and requeueWrong. In `tests/app/cards.test.ts` add “reports the displayed kind on choice, submission and give-up”. In `tests/app/SessionView.test.ts` add “rotates on resume and keeps the same prompt through retries”. Force a different draw on remount, assert identical sentence, answer ID and type after server another_word and network retry, and a fresh draw on advance. Check exact POST bodies exclude sentence, variant and previous type. Cover disabled variation and a non-posting independent repeat. Retain independent practice draws in `tests/app/PracticeView.test.ts`.
- Run `npm test -- tests/app/queue.test.ts tests/app/cards.test.ts tests/app/SessionView.test.ts tests/app/PracticeView.test.ts`. Expect absent history and missing submitted kind first.
- In `src/app/session/queue.ts` propagate previousPromptKind to graded SessionCard entries only. Clear it when cloning for practice. In `src/app/components/cards/answer.ts`, ChooseCard.vue and WriteCard.vue retain the selected PromptVariant locally with the original feedback sentence. Accept optional previous kind and a saved selection for a retry. Default to description when variation is disabled.
- In `src/app/views/SessionView.vue` retain the selection for the current card across attempt-key remounts. Reset on advance. Build AnswerInput from explicit answer fields plus promptKind derived from the displayed variant. Reuse pendingInput on network retry. Keep practice independent. Update PRODUCT_SPEC.md §4 with daily rotation and fallback.
- Commit `feat(app): rotate daily prompts and preserve the displayed type on retry`.

## Finish

Run /verify and report actual counts. Run gloss-reviewer on the feature range. Address critical and important findings test first and rerun checks. Record outcomes and deferred minor findings.
