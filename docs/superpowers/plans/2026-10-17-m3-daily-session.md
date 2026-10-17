# M3: Daily Session Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The "Today" daily session works end to end. The server builds and stores the day's plan, shows Flashcard / Choose / Write cards with hints and 🔊, records answers and applies progression on the server, re-asks wrong answers at the end as practice, and finishes with a summary and the streak.

**Architecture:**
- **Server:** a `SessionService`, sitting on new `PlanRepository` and `AnswerRepository` plus the existing repositories, owns plan building (`buildDailyPlan`), answer recording (`checkWritten`/`checkChoice` → `applyAnswer`), completion and the streak. Every write is a single `db.batch`. Session completion is decided inside the batch by SQL, so it holds even when meanings are deleted mid-day.
- **Client:**
  - A pure session controller builds the card queue. Card components only render and emit answers.
  - `SessionView` checks each answer locally for instant feedback, POSTs it with a client UUID (idempotent), and shows the server's result as final.

**Tech Stack:** TypeScript, Hono, D1, zod, Vue 3, Web Speech API, Vitest (`unit` jsdom + `worker` with `@cloudflare/vitest-plugin`).

**Spec:** [ARCHITECTURE_SPEC.md](../../../ARCHITECTURE_SPEC.md) §4.1, §5, §6, §7, §10. Product: [PRODUCT_SPEC.md](../../../PRODUCT_SPEC.md) §4, §5, §6, §9 (streak only). Carry-over notes: the end of [the M2 plan](2026-10-17-m2-words.md).

## Global Constraints

- All M2 constraints still hold: no SQL outside `src/worker/repositories/`, thin routes, JSON-only responses (never 204), the error-body shapes, `X-Local-Date` on all `/api/*` except health (read it with `c.get('localDate')`), the 16px / 44px / autocorrect-off UI rules.
- Answer ids are client-generated with `crypto.randomUUID()`. Posting the same id twice returns the stored outcome and changes nothing.
- **Session date is pinned.** An answer body carries `date` (the plan's date). The server accepts it only when it equals `localDate` or `addDays(localDate, -1)`, and uses it as `today` for `applyAnswer`. This keeps a session that crosses midnight working.
- **Modes.** A plan item with mode `write` accepts only `write`. A plan item with mode `choose` accepts `choose` or `write`: the client falls back to `write` when `chooseOptions` returns `null`.
- **Only daily-session answers are sent.** Flashcard self-grades and end-of-session practice repeats are never sent.
- **Practice repeats.** A graded `wrong` answer re-queues that meaning once, at the end of the session, as ungraded practice in the same step. A wrong practice answer is not re-queued again.
- **Hints.**
  - In Choose and Write, the description's `[...]` hints are hidden behind a tappable "translation" chip.
  - In Flashcards, the hints are visible.
  - Revealing the translation chip, or any Write hint (first letter, length, translation), sets `usedHint = true`.
- **🔊** speaks the word. In Choose and Write it appears only after the answer; in Flashcards it appears after the flip.
- **Examples** are shown blanked with `blankExamples(meaning.examples, acceptedForms(word))`.
- **Multi-meaning words.** After answering a word that has more than one meaning, the card shows `"<word>: <position> of <count> meanings"`.
- **Streak** = the number of consecutive `daily_completions` dates ending today, or ending yesterday if today isn't completed yet.
- **New migration** `migrations/0002_answer_transition.sql`: `ALTER TABLE answers ADD COLUMN transition TEXT;`. Never edit `0001_init.sql`.
- Exact copy:
  - Start button: `Start` / `Resume (N left)`
  - Done state: `Done for today 🎉`
  - Another-word prompt: `That's another word from your list. Which one is it?`
  - Almost: `Almost — it's spelled "<form>"`
  - Wrong: `The answer is "<word>"`
  - Flashcard buttons: `Show word`, `Knew it`, `Didn't`

## Review Focus

1. **A session crosses midnight.** Answers keep being accepted against the plan's date, and nothing is rejected as "not in plan". Pinned in Task 2.
2. **Double tap, retry after a network error, or two devices answering.** The same answer id is a no-op. A different id for an already-answered item gets 409 `already_answered`. The meaning is never counted twice. Pinned in Task 2 (API) and Task 5 (the UI doesn't advance before the server acknowledges; Retry reuses the id).
3. **A meaning in today's plan is deleted mid-session.** The session still completes and the streak is recorded. The client skips cards whose meaning has gone. Pinned in Task 2 (completion is computed in SQL; delete batches re-check it) and Task 3 (`buildQueue` skips missing meanings).
4. **Fewer than 4 words in the list.** Choose falls back to Write on both the client and the server, with no error. Pinned in Task 2 and Task 3.
5. **Reopening the app mid-session.** It resumes at the first unanswered plan item, and items already answered are not asked again. Pinned in Task 3 and Task 5.

---

### Task 1: Schema, shared session types, repositories

**Files:**
- Create: `migrations/0002_answer_transition.sql`
- Create: `src/shared/rules/streak.ts`
- Modify: `src/shared/rules/progression.ts` (`promoteToLearning` also sets `learnNextAt: null`), `tests/shared/rules/progression.test.ts`
- Modify: `src/shared/api.ts` (session contract types and new error bodies)
- Create: `src/worker/repositories/plans.ts`, `src/worker/repositories/answers.ts`
- Modify: `src/worker/repositories/meanings.ts` (add `updateProgressStmt`), `src/worker/repositories/mappers.ts` (`progressToColumns`)
- Test: `tests/shared/rules/streak.test.ts`, `tests/worker/session-repositories.test.ts`

**Interfaces:**
- Consumes: `Progress`, `Meaning`, `LocalDate`, `CardMode`, `AnswerResult` (types.ts); `PlanItemKind` (plan.ts); `Transition` (progression.ts); `addDays`.
- Produces:
  - `computeStreak(completedDates: LocalDate[], today: LocalDate): number`. The input can be in any order and may contain duplicates.
  - In `src/shared/api.ts`:

```ts
export interface TodayItem { position: number; meaningId: number; wordId: number; kind: PlanItemKind; mode: CardMode; answered: boolean }
export interface TodayResponse {
  date: LocalDate
  items: TodayItem[] | null            // null = no plan stored for this date yet
  preview: { reviews: number; learning: number }   // what Start would include now (dry run)
  streak: number
  completed: boolean                   // a daily_completions row exists for date
}
export interface AnswerInput { id: string; date: LocalDate; meaningId: number; mode: CardMode; rawAnswer?: string; chosenWordId?: number; usedHint: boolean }
export interface AnswerResponse { result: AnswerResult; counted: boolean; transition: Transition; meaning: Meaning; planComplete: boolean }
export interface SummaryResponse {
  date: LocalDate
  counts: { correct: number; wrong: number; almost: number }
  transitions: Array<{ meaningId: number; wordText: string; transition: Exclude<Transition, null> }>
  streak: number
}
```

  - `ApiErrorBody` gains three cases: `{ error: 'not_in_plan' }`, `{ error: 'already_answered' }`, and `{ error: 'another_word'; wordId: number }`.
  - `progressToColumns(p: Progress)`: maps the `Progress` fields to snake_case column values, the inverse of the progress part of `rowToMeaning`.
  - `MeaningRepository.updateProgressStmt(id: number, p: Progress): D1PreparedStatement`: writes all 13 progress columns, and nothing else.
  - `PlanRepository(db)`:
    - `findByDate(date): Promise<TodayItem[] | null>`: ordered by position. Returns `null` when there are no rows.
    - `findItem(date, meaningId): Promise<(TodayItem & { answeredAt: string | null }) | null>`
    - `insertItemStmts(date, items: Array<{ meaningId; kind; mode }>): D1PreparedStatement[]`: positions 1..n.
    - `markAnsweredStmt(date, meaningId, at): D1PreparedStatement`
    - `completeIfDoneStmt(date, at): D1PreparedStatement`: an `INSERT OR IGNORE INTO daily_completions` that inserts a row only if the date has at least one answered plan row and no unanswered ones.
    - `completeStmt(date, at): D1PreparedStatement`: an unconditional `INSERT OR IGNORE`.
    - `isCompleted(date): Promise<boolean>`
    - `completionDates(): Promise<LocalDate[]>`
  - `AnswerRepository(db)`:
    - `findById(id): Promise<{ id; meaningId; localDate; result; counted: boolean; transition: Transition } | null>`
    - `insertStmt(a: { id; meaningId; localDate; mode; rawAnswer; result; usedHint; counted; transition; createdAt }): D1PreparedStatement`
    - `summaryForDate(date): Promise<{ counts; transitions }>`: counts by `result`, plus non-null transitions joined to meanings and words. Answers whose meaning has been deleted disappear through the cascade.

- [ ] **Step 1: Write the failing tests**
  - streak:
    - `computeStreak([], '2026-10-17') === 0`
    - `computeStreak(['2026-10-15','2026-10-16','2026-10-17'], '2026-10-17') === 3`
    - Today not done yet: `computeStreak(['2026-10-15','2026-10-16'], '2026-10-17') === 2`
    - A gap: `computeStreak(['2026-10-14','2026-10-16'], '2026-10-17') === 1`
    - Duplicates and unsorted input are handled.
  - progression: `promoteToLearning` of `{ stage: 'new', learnNextAt: '2026-10-17T…' }` gives `learnNextAt: null`.
  - repositories (local D1). Insert a word with 3 meanings via the M2 repositories, then:
    - `updateProgressStmt` round-trips all 13 progress fields through `findById`. Give every field a distinct value.
    - `insertItemStmts` with 3 items, then `findByDate` gives positions `[1,2,3]` with `answered: false`. `findByDate` of another date gives `null`.
    - `markAnsweredStmt` on 2 of the 3 items, then `completeIfDoneStmt` gives `isCompleted === false`. Marking the 3rd, then `completeIfDoneStmt`, gives `true`. Running it again doesn't throw.
    - A plan whose rows were all deleted, through a cascade from deleting the word, gives `completeIfDoneStmt` → `isCompleted === false`: it needs at least one answered row.
    - The migration adds `answers.transition`: `insertStmt` with `transition: 'level-up'`, then `findById` returns `'level-up'`.
    - `summaryForDate`: answers on that date with results correct/correct/wrong/almost and one transition `'graduated'` give `counts {correct: 2, wrong: 1, almost: 1}` and one transition carrying `wordText`.
    - `completionDates` returns all the inserted dates.
- [ ] **Step 2: Run** `npx vitest run tests/shared/rules/streak.test.ts tests/shared/rules/progression.test.ts && npx vitest run --project worker tests/worker/session-repositories.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck` and `npx wrangler d1 migrations apply gloss-prod --local`. Expected: all PASS, and 0002 applied locally.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(db): session schema, plan and answer repositories, streak"`

---

### Task 2: Session service and routes

**Files:**
- Create: `src/worker/services/session.ts`, `src/worker/routes/session.ts`
- Modify: `src/worker/services/index.ts` (add `session`), `src/worker/app.ts` (mount the routes), `src/worker/validation.ts` (`answerInputSchema`), `src/worker/http.ts` (map the new errors)
- Modify: `src/worker/services/words.ts` and `src/worker/routes/{words,meanings}.ts`. `deleteMeaning` and `deleteWord` take `localDate`, and append `plans.completeIfDoneStmt(localDate, now)` to their batch.
- Test: `tests/worker/session-api.test.ts`

**Interfaces:**
- Consumes: the Task 1 repositories and types; `buildDailyPlan`, `applyAnswer`, `checkWritten`, `checkChoice`, `toAnswerResult`, `addDays`, `computeStreak`; the M2 `WordRepository.listAll` and `SettingsRepository.get`.
- Produces:
  - `SessionService` (constructed with `{ db, words, meanings, plans, answers, settings, now }`):
    - `today(date): Promise<TodayResponse>`
    - `start(date): Promise<TodayResponse>`
    - `answer(localDate, input: AnswerInput): Promise<Result<AnswerResponse>>`
    - `summary(date): Promise<SummaryResponse>`
  - `ServiceError` gains `not_in_plan` (409), `already_answered` (409), `another_word` with `wordId` (409), and `bad_date` (400, `{ error: 'validation', issues: ['date must be today or yesterday'] }`).
  - Routes:
    - `GET /api/today` → `TodayResponse`
    - `POST /api/today/start` → `TodayResponse`
    - `POST /api/answers` (`AnswerInput`) → `AnswerResponse`
    - `GET /api/today/summary` → `SummaryResponse`

**Behaviour:**
- **`today(date)`:**
  - Returns the stored items, or `null`.
  - `preview` is a dry run of `buildDailyPlan(allMeanings, settings, date)`: `reviews` is the count of review items, and `learning` is the count of the others.
  - Also returns `streak = computeStreak(completionDates, date)` and `completed`.
- **`start(date)`:**
  - If stored items exist, it returns `today(date)` unchanged.
  - Otherwise it builds the plan.
    - If the plan is empty, it runs `completeStmt(date)`, stores no plan, and returns `today(date)`. The next Start tries again (ARCH §6.3).
    - Otherwise, in one batch, it:
      - writes `promoteToLearning` for each promoted meaning;
      - sets `lastAskedDate = date` for every learning and intro item, applied after the promotion;
      - inserts the plan rows.
  - A primary-key conflict caused by a concurrent start is caught, and the stored plan is returned instead.
- **`answer(localDate, input)`:**
  1. If `input.date` is not `localDate` or the day before, return `bad_date`.
  2. If the answer id exists, return the stored outcome (result, counted, transition), the current meaning, and `planComplete = isCompleted(input.date)`. Write nothing.
  3. If the meaning is missing, return `not_found`.
  4. If there is no plan item for (`input.date`, meaningId), return `not_in_plan`. If the item has already been answered, return `already_answered`.
  5. Check the mode rule (Global Constraints). A violation is a validation error.
  6. Work out the result:
     - Write: `checkWritten(rawAnswer, meaning, allWords)`. If that gives `another-word`, return `another_word` with its `wordId` and write nothing.
     - Choose: `checkChoice(chosenWordId, meaning)`.
  7. Compute `applyAnswer(progress, { result, usedHint }, input.date)`.
  8. In one batch: insert the answer (`local_date = input.date`, `raw_answer` = the typed text or the chosen word's text), run `updateProgressStmt`, run `markAnsweredStmt`, and run `completeIfDoneStmt(input.date)`.
  9. Return `{ result, counted, transition, meaning, planComplete }`, where `meaning` and `planComplete` are read back after the batch.
- **`summary(date)`:** returns `summaryForDate` plus the streak.

- [ ] **Step 1: Write the failing tests.** Use `createApp({ jwks, now })` with a signed token and `X-Local-Date: 2026-10-17`. A helper seeds words through `POST /api/words`.
  - `today before start`: 2 new words → `items: null`, `preview: { reviews: 0, learning: 2 }`, `streak 0`, `completed false`.
  - `start` → 2 intro items. With fewer than 4 words they come back as `mode 'write'`; seed 5 words to get `'choose'`. The meanings are now `stage 'learning'`, `level 1`, `enteredLearningDate '2026-10-17'`, `lastAskedDate '2026-10-17'`, and `learnNextAt null`. A second `start` returns the same items.
  - `start with nothing to do` (no words) → `items: null`, `completed: true`, `streak: 1`.
  - `answer write correct` → `result 'correct'`, `counted true`, `meaning.progress.levelCorrect 1`, and the plan item is `answered`.
  - `answer write almost` (one typo, a word of 4+ letters) → `result 'almost'`, `counted false`.
  - `answer another word` → 409 `{ error: 'another_word', wordId }`. The item stays unanswered.
  - `answer choose wrong` (chosenWordId of another word) → `result 'wrong'`, `counted true`, `levelCorrect 0`.
  - `same id twice` → identical bodies, and the answers table has 1 row.
  - `different id, same item` → 409 `already_answered`.
  - `not in plan` → 409 `not_in_plan`.
  - `date pinning`: an `X-Local-Date: 2026-10-18` header with `date: '2026-10-17'` is accepted. `date: '2026-10-15'` → 400.
  - `mode rule`: a `choose` item answered with `write` is accepted. A `write` item answered with `choose` → 400.
  - `completion`: answering every item → the last response has `planComplete: true`, and `GET /api/today` has `completed: true` and `streak: 1`.
  - `delete mid-session completes`: 2 items. Answer the first, then `DELETE /api/meanings/<second>` (the last meaning of its word) → `GET /api/today` has `completed: true`.
  - `summary`: after answering correct and wrong → `counts { correct: 1, wrong: 1, almost: 0 }`. A meaning that graduated appears in `transitions` with `'graduated'`. To set that up, put it at L2 with levelCorrect 1 and lastCountedDate yesterday using raw SQL before `start`.
  - Every response is JSON.
- [ ] **Step 2: Run** `npx vitest run --project worker tests/worker/session-api.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS. Then, in `npm run dev`, curl `GET /api/today` and `POST /api/today/start` (with `X-Local-Date` and `content-type: application/json`). Expected: JSON.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(api): daily session — today, start, answers, summary"`

---

### Task 3: Client session API, controller, speech, store patch

**Files:**
- Create: `src/app/sessionApi.ts`, `src/app/session/queue.ts`, `src/app/speech.ts`
- Modify: `src/app/store/words.ts` (add `upsertMeaning`)
- Test: `tests/app/queue.test.ts`, `tests/app/speech.test.ts`, `tests/app/store.test.ts` (extend)

**Interfaces:**
- Consumes: the Task 1 `src/shared/api.ts` types, `apiJson`, `canChoose`, `wordsState`.
- Produces:
  - `sessionApi`:
    - `getToday(): Promise<TodayResponse>`
    - `startToday(): Promise<TodayResponse>`
    - `postAnswer(input: AnswerInput): Promise<AnswerResponse>`
    - `getSummary(): Promise<SummaryResponse>`

    The object has these methods, plus a named export for each.
  - `queue.ts`:

```ts
export type Step = 'flashcard' | 'choose' | 'write'
export interface SessionCard { key: string; meaningId: number; wordId: number; step: Step; graded: boolean; practice: boolean }
export function buildQueue(items: TodayItem[], words: Word[]): SessionCard[]
export function requeueWrong(queue: SessionCard[], card: SessionCard): SessionCard[]
export function meaningNote(word: Word, meaningId: number): string | null
```

    - `buildQueue`:
      - Takes unanswered items in position order and skips any whose meaning is no longer in `words`.
      - An `intro` item becomes two cards, `flashcard` (`graded: false`) and then `choose` (`graded: true`).
      - Any `choose` step becomes `write` when `!canChoose(words)`.
      - Keys are unique and stable.
    - `requeueWrong`: appends `{ ...card, key: card.key + ':practice', graded: false, practice: true }` only when `card.graded`, and returns a new array.
    - `meaningNote` returns `"bank: 1 of 2 meanings"` when the word has more than one meaning, and `null` otherwise.
  - `speech.ts`: `speak(text: string, synth: SpeechSynthesis | undefined = globalThis.speechSynthesis, storage = localStorage): boolean`.
    - It cancels any current speech, then speaks an utterance with `lang = 'en-US'`.
    - Voice choice: the voice whose `voiceURI` equals `localStorage['gloss:voice']` (M4 sets this), else the first voice whose `lang` starts with `en`, else the default.
    - It returns `false`, without throwing, when speech synthesis is unavailable. Storage access is wrapped in try/catch.
  - `upsertMeaning(m: Meaning): void`: replaces the meaning inside its word in `wordsState.words`. It does **not** bump the mutation sequence, so rapid answers can't cause refetch loops.

- [ ] **Step 1: Write the failing tests**
  - queue:
    - Items `[intro m1, learning(choose) m2, review(write) m3]` with 5 words give steps `['flashcard','choose','choose','write']` and graded `[false,true,true,true]`.
    - With 3 words, every `choose` becomes `write`.
    - Answered items and items whose meaning is missing are skipped.
    - All keys are unique.
    - `requeueWrong` on a graded card appends a practice card. On a practice card it returns the queue unchanged.
    - `meaningNote(bank, secondMeaningId) === 'bank: 2 of 2 meanings'`, and it's `null` for a single-meaning word.
  - speech:
    - A fake synth with voices `[{lang:'ru-RU'},{lang:'en-GB', voiceURI:'x'}]` → it calls `cancel` then `speak`, and the utterance has the en-GB voice and `lang 'en-US'`.
    - A stored `gloss:voice` picks that voice.
    - An `undefined` synth → returns `false`.
    - Storage that throws → it still speaks.
  - store: after `upsertMeaning(updated)`, `wordsState.words` holds the updated meaning. A `loadWords` that is in flight is **not** discarded because of it.
- [ ] **Step 2: Run** `npx vitest run --project unit tests/app/queue.test.ts tests/app/speech.test.ts tests/app/store.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(app): session API, card queue, speech, meaning patch"`

---

### Task 4: Card components

**Files:**
- Create: `src/app/components/cards/CardPrompt.vue`, `FlashCard.vue`, `ChooseCard.vue`, `WriteCard.vue`, `SpeakButton.vue`
- Test: `tests/app/cards.test.ts`

**Interfaces:**
- Consumes: `splitDescription`, `blankExamples`, `acceptedForms`, `writeHints`, `chooseOptions`, `checkWritten`, `checkChoice`, `speak`.
- Produces components. Each takes `meaning: Meaning`, `word: Word` and `words: Word[]`. None of them call the API.
  - `CardPrompt`:
    - Props: `{ meaning, word, hideHints: boolean }`, plus an `@hint` emit.
    - Shows the part of speech, the description and the blanked examples.
    - When `hideHints` is true, each hint segment renders as a `translation` button that reveals its text on tap and emits `hint` the first time.
  - `FlashCard`:
    - Emits `done`, with no payload.
    - Shows the prompt with hints visible, and a `Show word` button.
    - After the flip it shows the word, `SpeakButton`, `Knew it` and `Didn't`. Either button emits `done`.
  - `ChooseCard`:
    - Props: `{ ..., rng?: () => number }`. Emits `answer: { mode: 'choose'; chosenWordId: number; usedHint: boolean; local: AnswerResult }`.
    - Shows 4 option buttons from `chooseOptions` and the hidden-hint prompt.
    - On tap it locks the options and emits.
  - `WriteCard`:
    - Emits `answer: { mode: 'write'; rawAnswer: string; usedHint: boolean; local: CheckResult }`.
    - The input has `autocapitalize="off" autocorrect="off" spellcheck="false"` and `enterkeyhint="done"`.
    - A `Hint` button reveals, in order: the first letter, the `lengthPattern`, and the translation. It is disabled once all three are shown, or once two are shown and there is no translation.
    - Submitting runs `checkWritten`.
      - On `another-word` it shows the exact another-word copy, clears the input and does **not** emit.
      - Otherwise it emits once and locks.
    - An empty input can't be submitted.
  - `SpeakButton`:
    - Props: `{ text }`.
    - A `🔊` button with `aria-label="Pronounce"` that calls `speak(text)`.
    - Hidden when `speechSynthesis` is unavailable.

  The parent (Task 5) shows the result feedback, the 🔊 after answering, and Next, using the server's response.

- [ ] **Step 1: Write the failing tests** (`@vue/test-utils`, fixtures from `tests/app/fixtures.ts`)
  - `CardPrompt` with `hideHints` shows a `translation` button instead of the `[неохочий]` text. Tapping it shows the text and emits `hint` exactly once, even on a second tap. The examples are blanked (`'She was ______ to leave.'`).
  - `FlashCard` shows the hint text visibly. `Show word` reveals the word and the 🔊. `Knew it` emits `done`.
  - `ChooseCard` with a seeded rng and 5 words shows 4 distinct options, including the target. Tapping the target emits `{ chosenWordId: target.wordId, local: 'correct', usedHint: false }`. Tapping the translation chip first gives `usedHint: true`. A second tap after answering emits nothing.
  - `WriteCard`:
    - Typing `'Reluctant '` and submitting emits `local.kind 'correct'`.
    - Typing another list word shows the another-word copy and emits nothing. The user can then type the right word, which emits.
    - Pressing Hint once shows `r`. Twice shows `r _ _ _ _ _ _ _ _`. The next emit has `usedHint: true`.
    - The input attributes are asserted.
  - `SpeakButton` with a stubbed `globalThis.speechSynthesis` calls `speak` on click. With it undefined, nothing is rendered.
- [ ] **Step 2: Run** `npx vitest run --project unit tests/app/cards.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(app): flashcard, choose and write cards"`

---

### Task 5: Today and session screens

**Files:**
- Create: `src/app/views/TodayView.vue`, `src/app/views/SessionView.vue`, `src/app/components/SessionSummary.vue`
- Modify: `src/app/router.ts`. `/` becomes `TodayView`, and `/session` is added. Delete `src/app/views/HomeView.vue`; the build version moves to a small footer line in TodayView, read from `/api/health`.
- Test: `tests/app/TodayView.test.ts`, `tests/app/SessionView.test.ts`

**Interfaces:**
- Consumes: `sessionApi` (mocked in tests), `buildQueue`, `requeueWrong`, `meaningNote`, `wordsState` and `upsertMeaning`, the card components, `SpeakButton`, `ApiError`, `localDate`.
- Produces: the routes `/` and `/session`.

**Behaviour:**
- **TodayView**
  - On mount it calls `getToday()`. It shows:
    - the streak as "🔥 N-day streak", only when N > 0;
    - "R reviews · L learning", from the preview when `items` is null, otherwise from the unanswered items by kind.
    - Plus one of three states:
      - **No plan yet:** a `Start` button. Tapping it calls `startToday()`, then navigates to `/session` when items exist, or shows `Done for today 🎉` when there are none.
      - **Plan with unanswered items:** `Resume (N left)`, which goes to `/session`.
      - **`completed`, or every item answered:** `Done for today 🎉`.
  - It refetches when it becomes visible again.
- **SessionView**
  - It waits for `wordsState.status === 'ready'`, then calls `getToday()`.
    - If `items` is null, it calls `startToday()`.
    - It then sets `queue = buildQueue(items, wordsState.words)`, and pins `date` to the response's `date`.
  - For each card it renders the matching card component, plus a progress line "card i of n".
  - On `answer`:
    - **Graded card:** it immediately shows the local result as provisional feedback. It then calls `postAnswer({ id, date, meaningId, ...payload })`. The `id` is generated once per card, so Retry reuses it.
      - On success, it shows the **server's** result. If that differs from the local result, the server's wins. It also calls `upsertMeaning(resp.meaning)`, and calls `requeueWrong` when `result === 'wrong'`.
      - On `ApiError('network')`, it shows "Couldn't save — check your connection" with a `Retry` button.
      - On a 409 `already_answered`, it treats the card as done and moves on.
      - On a 404 `not_found` or a 409 `not_in_plan`, it skips the card.
      - `Next` stays disabled until the server has acknowledged.
    - **Practice card:** it shows the local result only and sends nothing. A wrong practice answer is not re-queued.
  - **Feedback copy:**
    - correct: `✅ Correct`
    - almost: the Almost copy. Use `local.expected` when the local result was also almost; otherwise use `word.text`.
    - wrong: the Wrong copy
  - After any answer it shows `SpeakButton(word.text)` and `meaningNote` (when it isn't null).
  - Once the queue is exhausted it calls `getSummary()` and renders `SessionSummary`:
    - "✅ C correct · ❌ W wrong" (with "· 🟡 A almost" when A > 0);
    - one line per transition: graduated → "<word> graduated to Review", level-up → "<word> moved to Level 2", step-up → "<word> review step up", known → "<word> is now Known", back-to-learning → "<word> back to Learning";
    - the streak;
    - a `Done` button that goes to `/`.

- [ ] **Step 1: Write the failing tests.** Mock `sessionApi`, preset `wordsState` (status `ready`, 5 words), and use a memory router.
  - TodayView:
    - `items: null`, `preview {reviews: 2, learning: 3}`, `streak 4` → shows "🔥 4-day streak", "2 reviews · 3 learning" and `Start`. Tapping `Start` calls `startToday`, then the route becomes `/session`.
    - A plan with 3 unanswered items → `Resume (3 left)`.
    - `completed: true` → `Done for today 🎉`.
  - SessionView:
    - Items `[intro m1]`: a FlashCard is shown first. `Knew it` → ChooseCard. Tapping the right option calls `postAnswer` once with `{ id: <uuid>, date: '2026-10-17', meaningId: m1, mode: 'choose', chosenWordId, usedHint: false }`. `Next` is disabled until the promise resolves.
    - A wrong graded Write answer (server `result 'wrong'`) → after the last card, a practice card for the same meaning appears. Answering it doesn't call `postAnswer`.
    - `postAnswer` rejecting with `ApiError('network')` shows `Retry`. Tapping `Retry` calls `postAnswer` again with the **same** `id`.
    - Server result `'almost'` while the local result was `'correct'` shows the Almost copy (the server wins).
    - A 404 on answer skips to the next card.
    - The end shows the summary from `getSummary` (counts plus a "graduated to Review" line). `Done` goes to `/`.
    - Resume: items where position 1 is answered and position 2 isn't → the first card shown is for position 2.
- [ ] **Step 2: Run** `npx vitest run --project unit tests/app/TodayView.test.ts tests/app/SessionView.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run build`. Expected: PASS. Then, in `npm run dev`: add 5 words, Start, and play through the session with a mix of answers, including one wrong. Check the summary, and check that `GET /api/today` reports `completed: true`.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(app): today screen and daily session flow"`

---

## Notes carried into M4 (from the M3 final review)

- **Card feedback.** Before building free practice, pull the feedback, 🔊 and meaning-note rendering out of SessionView into a `CardFeedback` component.
- **Settings validation.** Settings must reject `queue_size` or `daily_learning` below 1. Otherwise an empty plan auto-completes the day and inflates the streak.
- **What counts as "correct".** Pick one definition for statistics. The session summary counts a hinted correct answer as correct, but `meanings.correct_count` counts only correct answers without a hint.
- **Stale badges.** A bootstrap still in flight can overwrite `upsertMeaning` progress, because it doesn't bump `mutationSeq`. Today that's cosmetic. It will show up on M4 practice and stats badges.
- **Voice picker.** It should listen for `voiceschanged`, since iOS fills `getVoices()` lazily. Never call `speak` after an `await`.
- **Known minors still open:**
  - When the end of the queue isn't usable, practice placement picks the earliest valid slot, so a practice card can come back after a single card. The latest valid slot would be closer to "at the end".
  - The screen goes blank if the current word is deleted mid-card.
  - A meaning deleted between the read and the batch in `start` or `answer` causes a 500. Retrying recovers.
  - No test covers the concurrent-Start race.
