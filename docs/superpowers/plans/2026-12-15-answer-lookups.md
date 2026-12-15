# GLOSS-001 — Answer lookup implementation plan

Follow the [approved design](../specs/2026-12-15-answer-lookups-design.md).
Keep Choose and exact Write reads independent of vocabulary size. Measure
the extra work for misses using the same local D1 fixture before and after.

## Constraints and review focus

Work on development with migrated test D1 only. Keep SQL in repositories,
grading in shared rules and the transaction in SessionService. Preserve the
API, validation order, replay, atomic writes, client and schema. Watch for
deleted choices, mixed parts of speech across sibling meanings, ambiguous
aliases and edits from another device between reads. Never use a partial
word list to finalize a non-exact result.

For each task, run the named failing test first, implement, rerun it and run
`npm test` (all tests pass), `npm run typecheck` and `npm run build`
(both exit 0) before committing with the required model trailer.

## 1. Capture the local baseline

Create `tests/worker/answer-lookups.test.ts` and a test-only fixture in
`tests/worker/answer-lookup-fixture.ts`. Start with “measures vocabulary
reads for 5,000 meanings”. Assert the seed counts and that instrumented
`WordRepository.listAll()` returns 5,000 words with one meaning each and
reports at least 10,000 rows read. Expect failure on the empty fixture.

Run `npm test -- --project worker tests/worker/answer-lookups.test.ts`.
Implement deterministic bulk seeding and a test D1 wrapper that records
vocabulary statement metadata, including batch results. Use an equivalent
single-row all() read in the wrapper if first() hides metadata. Keep test
instrumentation out of production. Expect the fixture assertions to pass.

Exercise `servicesFor(env, now).session.answer(date, input)` on preseeded
plan items for Choose, exact Write and a wrong Write. Use distinct IDs and
unanswered items per sample to avoid replay. Exclude setup from timing.
Discard two warmups and record the median of nine calls per case, with
vocabulary rows read and grading results. Keep elapsed times informational.
Save baseline output in the task notes for comparison.

Commit `test(worker): measure answer lookups on a 5000-meaning fixture`.

## 2. Read only the chosen spelling

In `tests/worker/session-api.test.ts`, add “Choose logs the selected spelling
without listing words”. Spy on `WordRepository.prototype.listAll` after Start,
restore after the request and check the answer log. Cover correct and wrong
choices, an unknown ID (empty spelling) and replay (one saved row).

Run `npm test -- --project worker tests/worker/session-api.test.ts -t Choose`.
Expect the no-list assertion to fail first. Add
`findTextById(id: number): Promise<string | null>` in
`src/worker/repositories/words.ts` using a primary-key lookup. In
`src/worker/services/session.ts` keep checkChoice, use the selected spelling
or an empty string and move listAll into Write. Expect all selected tests to pass.

Commit `perf(worker): fetch only the chosen spelling for answer logs`.

## 3. Short-circuit exact Write answers and compare results

In `tests/worker/session-api.test.ts`, add “Write accepts a sibling form
without listing words”. Use a verb target, a sibling alias, mixed case,
extra spaces and leading “to”. Check the original raw input is logged.
Cover a non-verb target, an alias shared with another word, Almost and
Wrong. For plane versus plant assert 409 another_word, no saved attempt,
then a successful retry with the same UUID.

Run `npm test -- --project worker tests/worker/session-api.test.ts -t Write`.
Expect the exact-answer no-list assertion to fail. In
`src/worker/services/session.ts` call `words.findById(meaning.wordId)`,
then `checkWritten(rawAnswer, meaning, [word])` when available. Accept only
correct immediately. Otherwise rerun the original full-list check, including
when the target disappeared. Expect all selected tests to pass.

Rerun the task 1 command. Add assertions in the benchmark test for bounded
common-path reads and unchanged results. Record before/after rows, median
times and fallback overhead. Local timings cannot verify the
production CPU limit. Run /verify and request gloss-reviewer
on the implementation range. Resolve important findings test first and
record remaining limitations.

Commit `perf(worker): avoid full vocabulary reads for exact written answers`.
