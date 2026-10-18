# M4 — Free Practice, Statistics, Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the last three v1 screens:
- **Free practice:** any scope and mode, entirely local, and it never affects anything.
- **Statistics:** streak, meanings per stage, most-missed, and per-meaning dates.
- **Settings:** the daily learning count, the queue size, and the pronunciation voice.

It also folds in the carry-over items from the M3 review.

**Architecture:**
- **Free practice and statistics are computed in the browser** from the word list that is already loaded. No new tables or endpoints are needed. Every meaning's progress, including `correctCount` and `wrongCount` (daily-session only), is already in the store, and the streak comes from `GET /api/today`.
- **Settings get the only new endpoint**, `PUT /api/settings`, behind a new `SettingsService`. This fixes the M2 layering nit where the bootstrap route called a repository directly.
- **The pronunciation voice is a per-device setting** kept in `localStorage`, as ARCH §5 already says.
- **Card feedback becomes a shared `CardFeedback` component**, so the daily session and practice render feedback the same way.

**Tech Stack:** TypeScript, Hono, D1, zod, Vue 3 + Vue Router, Web Speech API, Vitest (the `unit` project runs in jsdom with `@vue/test-utils`; the `worker` project uses `@cloudflare/vitest-plugin`).

**Spec:**
- [ARCHITECTURE_SPEC.md](../../../ARCHITECTURE_SPEC.md): §5 (settings, voice per device), §7, §7.1, §10.
- [PRODUCT_SPEC.md](../../../PRODUCT_SPEC.md): §7 (free practice), §8 (per-meaning info), §9 (statistics), §10 (settings).
- Carry-over notes: the end of [the M3 plan](2026-10-17-m3-daily-session.md).

## Global Constraints

- All M2 and M3 constraints still hold:
  - no SQL outside `src/worker/repositories/`, and routes stay thin;
  - every response is JSON (never 204), with the existing error-body shapes;
  - every request carries `X-Local-Date`;
  - the UI rules: 16px font, 44px tap targets, autocorrect off on answer and word fields, and `max-width: 640px`;
  - `speak()` is only ever called synchronously inside a tap handler, never after an `await`.
- **Free practice is local only.** It never calls `sessionApi`, `wordsApi`, or `apiFetch`, and it never changes the store or progress. A wrong practice answer is asked again once, at the end of the practice round.
- **Practice round size:** at most `PRACTICE_SIZE = 20` meanings, chosen at random with an injectable `rng`, then spread so no two meanings of the same word are adjacent when that's possible.
- **Practice scopes:**
  - `all`: every meaning.
  - `learning`, `review`, `known`: by stage.
  - `most-missed`: `wrongCount > 0`, sorted by `wrongCount` desc, then `correctCount` asc, then id; top 20.
  - `recent`: by meaning `createdAt` desc; top 20.
- **Practice modes:** `flashcard`, `choose`, `write`. Choose falls back to Write when `!canChoose(words)`.
- **Statistics (PRODUCT §9) count daily-session answers only.** Use `progress.correctCount` and `progress.wrongCount` (daily-session, effective-correct only) as the one definition of correct/wrong, with no new queries. The session summary gets the same definition: hinted-correct answers are reported separately as `hinted` and no longer counted in `correct`.
- **Settings ranges:** `dailyLearning` is an integer from 1 to 50; `queueSize` is an integer from 1 to 100. Outside those ranges the API returns 400 `validation`. A change takes effect from the next plan built: today's stored plan is frozen and never changes.
- **Voice storage:** key `localStorage['gloss:voice']` holds a `voiceURI`. If the key is absent, the voice is the device default. All storage access goes through `window.localStorage`, guarded by `typeof window`, inside try/catch.
- **Navigation:** `Today · Words · Practice · Stats · ⚙︎`. The last item is a Settings link with `aria-label="Settings"`. The nav uses `flex-wrap: wrap` and must not scroll sideways at 320px width.
- **Build version:** shown on the Settings screen. Remove it from the Today footer.
- Exact copy:
  - Practice setup button: `Start practice`
  - Empty scope: `Nothing to practise in this scope yet.`
  - Practice end: `Practice again` / `Done`
  - Settings save: `Save` → `Saved`
  - Voice test button: `Test voice`
  - Voice default option: `Device default`

## Review Focus

1. **Practice must leave no trace.** A practice round makes no network calls and doesn't change `wordsState`, including wrong answers and hints. Pinned in Task 3 (spy on `fetch` and the API modules, and deep-compare the store before and after).
2. **Bad settings values:** `0`, `-1`, `2.5`, `"abc"`, `51`, and an empty field are rejected by the API (400) and blocked in the form with a message. A valid change doesn't alter today's already-built plan. Pinned in Task 1 and Task 5.
3. **iOS voice loading:** `getVoices()` is empty at first, and then `voiceschanged` fires. The picker fills in when it does, and a stored voice that no longer exists falls back to `Device default` without an error. Pinned in Task 5.
4. **Empty or small scopes:** no Known meanings, `most-missed` with no misses, or fewer than 4 words. The user sees the empty-state copy, or Choose falls back to Write; it never crashes or shows a blank card. Pinned in Task 3.
5. **A word deleted on another device mid-session or mid-practice:** the current card is skipped instead of leaving a blank screen. Pinned in Task 2 (session) and Task 3 (practice).

---

### Task 1: Settings API, service layering, summary "hinted"

**Files:**
- Create: `src/worker/services/settings.ts`, `src/worker/routes/settings.ts`
- Modify: `src/worker/repositories/settings.ts` (add `updateStmt(s: Settings)`), `src/worker/services/index.ts` (`settings` is now a `SettingsService`), `src/worker/routes/bootstrap.ts` (calls `settings.get()` on the service), `src/worker/services/session.ts` (use the service's `get()`), `src/worker/validation.ts` (`settingsSchema`), `src/worker/app.ts` (mount the routes)
- Modify: `src/worker/repositories/answers.ts` (`summaryForDate`: `correct` = correct answers with `used_hint = 0`; add `hinted` = correct answers with `used_hint = 1`), `src/shared/api.ts` (`SummaryResponse.counts.hinted: number`; `SettingsResponse`)
- Modify: `src/app/components/SessionSummary.vue` (add `· 💡 H with hint` when H > 0)
- Test: `tests/worker/settings-api.test.ts`, `tests/worker/session-api.test.ts` (extend), `tests/app/SessionView.test.ts` or `tests/app/SessionSummary.test.ts` (extend or add)

**Interfaces:**
- Consumes: `SettingsRepository`, `servicesFor`, `parseBody`, and the M3 session routes.
- Produces:
  - `export interface SettingsResponse { settings: Settings }` in `src/shared/api.ts`.
  - `SettingsService` with `get(): Promise<Settings>` and `update(s: Settings): Promise<Settings>`.
  - `PUT /api/settings` taking `{ dailyLearning: number; queueSize: number }` and returning `SettingsResponse`.
  - `settingsSchema` in zod: both fields are integers, `dailyLearning` 1–50, `queueSize` 1–100.

- [ ] **Step 1: Write the failing tests**
  - Settings API:
    - `PUT /api/settings` with `{ dailyLearning: 5, queueSize: 8 }` → 200 `{ settings: { dailyLearning: 5, queueSize: 8 } }`, and `GET /api/bootstrap` then returns the same settings.
    - Each of these returns 400 `validation`: `dailyLearning` = `0`, `-1`, `2.5`, `51`, `"abc"`; `queueSize` = `0` or `101`; a missing field; a non-JSON body.
  - Frozen plan: seed 5 words and `POST /api/today/start` (5 intro items, the defaults are 10/15). Then `PUT /api/settings { dailyLearning: 1, queueSize: 1 }`. A second `POST /api/today/start` and `GET /api/today` still return the same 5 items.
  - Summary: answer one item correct with `usedHint: true` and another correct without a hint → `counts { correct: 1, hinted: 1, wrong: 0, almost: 0 }`.
  - SessionSummary: with `hinted: 2` it renders `· 💡 2 with hint`; with `hinted: 0` that part is absent.
- [ ] **Step 2: Run** `npx vitest run --project worker tests/worker/settings-api.test.ts tests/worker/session-api.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS, and the output has no warnings.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(api): settings endpoint and service; summary reports hinted answers"`

---

### Task 2: Shared card feedback, session hardening

**Files:**
- Create: `src/app/components/cards/CardFeedback.vue`
- Modify: `src/app/views/SessionView.vue` (render feedback through `CardFeedback`; skip a vanished card), `src/app/session/queue.ts` (`requeueWrong` fallback picks the **latest** valid slot)
- Test: `tests/app/CardFeedback.test.ts`, `tests/app/queue.test.ts` (extend), `tests/app/SessionView.test.ts` (extend; existing tests must still pass unchanged)

**Interfaces:**
- Consumes: `SpeakButton`, `meaningNote`, and the M3 feedback copy rules.
- Produces:
  - `CardFeedback` props: `{ result: AnswerResult; usedHint: boolean; almostForm: string | null; word: Word; note: string | null }`. It renders:
    - the feedback line, exactly as M3 does today: `✅ Correct`, `✅ Correct (hint used — not counted)`, `Almost — it's spelled "<almostForm ?? word.text>"`, or `The answer is "<word.text>"`;
    - the word in bold with `SpeakButton`;
    - the note.
  - It has a default slot for the action buttons (Next, Retry, and so on), which the parent supplies.
  - A prop `showHintNote: boolean` (default `true`). Practice passes `false`, and then the correct line is just `✅ Correct`, because nothing is counted in practice anyway.

**Behaviour:**
- **Vanished card.** If `current` becomes null while the session is in the `cards` phase (a background refresh removed the word), SessionView calls `settle()`. That skips to the next card or ends with the summary.
- **Practice placement.** In `requeueWrong`, when the end of the queue would put the card next to a card of the same word, choose the **latest** valid slot at or after `index + 2`, not the earliest.

- [ ] **Step 1: Write the failing tests**
  - `CardFeedback`:
    - `result: 'almost', almostForm: 'reluctantly'` → `Almost — it's spelled "reluctantly"`.
    - `result: 'correct', usedHint: true` → the hint-used line.
    - The same with `showHintNote: false` → `✅ Correct`.
    - A slot button renders inside the component.
  - queue: for `[A1,B,C,D,E,A2]` with a wrong answer on `A1` at index 0, the practice card goes at index 4 (between D and E), not 2.
  - SessionView: while a card is showing, remove its word from `wordsState.words` → the next card appears, or the summary if it was the last.
- [ ] **Step 2: Run** `npx vitest run --project unit tests/app/CardFeedback.test.ts tests/app/queue.test.ts tests/app/SessionView.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** SessionView's template keeps the same text and buttons, so the existing tests pass unchanged.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `git add -A && git commit -m "refactor(app): shared card feedback; skip vanished cards; later practice slot"`

---

### Task 3: Free practice

**Files:**
- Create: `src/app/practice/queue.ts`, `src/app/views/PracticeView.vue`
- Modify: `src/app/router.ts` (add `/practice`), `src/shared/rules/constants.ts` (`PRACTICE_SIZE = 20`)
- Test: `tests/app/practiceQueue.test.ts`, `tests/app/PracticeView.test.ts`

**Interfaces:**
- Consumes: `Word`, `Meaning`, `canChoose`, `SessionCard`/`Step` (`src/app/session/queue.ts`), the card components, `CardFeedback`, `wordsState` (read-only), `meaningNote`.
- Produces:

```ts
export type PracticeScope = 'all' | 'learning' | 'review' | 'known' | 'most-missed' | 'recent'
export type PracticeMode = 'flashcard' | 'choose' | 'write'
export function practiceMeanings(words: Word[], scope: PracticeScope): Meaning[]   // ordering per Global Constraints; at most PRACTICE_SIZE for most-missed and recent
export function buildPracticeQueue(words: Word[], scope: PracticeScope, mode: PracticeMode, rng: () => number): SessionCard[]
```

`buildPracticeQueue`:
- Takes `practiceMeanings`. For `all`, `learning`, `review` and `known`, it randomly samples up to `PRACTICE_SIZE` with `rng`.
- Shuffles with Fisher–Yates using `rng`, then spreads cards so the same word isn't adjacent when possible. Reuse the feasibility approach from `plan.ts` by extracting `spreadSameWord` to `src/shared/rules/spread.ts` (generic over `{ wordId }`) and importing it in both places.
- Builds one card per meaning with `step = mode`, falling back to `write` for `choose` when `!canChoose(words)`. Every card has `graded: false` and `practice: true`. Keys are unique.

**PracticeView behaviour:**
- **Setup.** Two segmented controls: scope (`All`, `Learning`, `Review`, `Known`, `Most missed`, `Recently added`) and mode (`Flashcards`, `Choose`, `Write`). The selection is remembered in `sessionStorage` (guarded). Then the `Start practice` button. If the queue is empty, show the empty-scope copy.
- **Cards.**
  - Same card components as the session, with `CardFeedback` (`showHintNote: false`) and `Next`. Feedback comes only from the local result: `ChooseCard`'s `local`, or `WriteCard`'s `local.kind`, where `another-word` is handled inside WriteCard.
  - Flashcards: both `Knew it` and `Didn't` advance, and `Didn't` counts as wrong in the local tally.
  - A wrong answer (or `Didn't`) re-queues the card once at the end. Keep a `Set` of meaning ids already re-queued in this round. Re-queue only when the id isn't in the set, appending `{ ...card, key: card.key + ':again' }` at the end; the session's `requeueWrong` isn't used here, because every practice card is `graded: false`.
  - Cards whose word has vanished are skipped.
- **End.** A local tally, `✅ C correct · ❌ W wrong` (and `· 🟡 A almost` when A > 0), then `Practice again` (back to setup with the same choices) and `Done` (to `/`).
- **Isolation.** Practice never imports `sessionApi`, `wordsApi` or `api`. Choose options use `Math.random` unless an `rng` is injected through a prop, for tests.

- [ ] **Step 1: Write the failing tests**
  - practice queue (fixtures with a mix of stages, counts and dates):
    - `practiceMeanings(words, 'known')` returns only Known meanings.
    - `'most-missed'` gives wrongCount 5 (correct 1), then wrongCount 5 (correct 3), then wrongCount 2, and excludes wrongCount 0.
    - `'recent'` is ordered by `createdAt` desc and capped at 20 out of 25.
    - `buildPracticeQueue` with 30 meanings and scope `all` gives 20 cards, all `practice: true` and `graded: false`.
    - The same seed gives the same order.
    - With 3 words, mode `choose` gives every step as `write`.
    - No two adjacent cards share a word when that's feasible (property test over 100 seeds).
    - `plan.ts` tests still pass after extracting `spreadSameWord`.
  - PracticeView. Use the mounted view and a memory router, and spy on `globalThis.fetch` plus `vi.mock` of `sessionApi` and `wordsApi`:
    - Choose `Known` + `Write` → `Start practice` → a WriteCard for a Known meaning.
    - Answer wrong, finish the round → the practice repeat appears once at the end. Answer it wrong again → the round ends.
    - The tally shows `✅ 0 correct · ❌ 2 wrong`.
    - `fetch`, `postAnswer` and `updateMeaning` are never called. `wordsState.words` deep-equals its value from before the round.
    - A scope with no meanings shows `Nothing to practise in this scope yet.`.
    - `Practice again` returns to setup with the same scope and mode selected.
    - Removing the current card's word from the store mid-card skips to the next card.
- [ ] **Step 2: Run** `npx vitest run --project unit tests/app/practiceQueue.test.ts tests/app/PracticeView.test.ts tests/shared/rules/plan.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(app): free practice"`

---

### Task 4: Statistics

**Files:**
- Create: `src/app/stats.ts`, `src/app/views/StatsView.vue`
- Modify: `src/app/router.ts` (add `/stats`), `src/app/components/MeaningSummary.vue` (add the per-meaning dates)
- Test: `tests/app/stats.test.ts`, `tests/app/StatsView.test.ts`, `tests/app/WordsView.test.ts` (extend)

**Interfaces:**
- Consumes: `wordsState`, `getToday` (for `streak`), `formatDate`, `localDate`, `stageBadge`.
- Produces:

```ts
export interface Stats {
  stages: { new: number; learning: number; review: number; known: number }
  mostMissed: Array<{ meaningId: number; wordId: number; wordText: string; description: string; wrongCount: number; correctCount: number }>
  totals: { correct: number; wrong: number }
}
export function computeStats(words: Word[], limit = 10): Stats
```

`mostMissed` covers meanings with `wrongCount > 0`, ordered by `wrongCount` desc, then `correctCount` asc, then `meaningId`, up to `limit` entries. `description` has the hints stripped via `stripHints`.

**StatsView behaviour:**
- `🔥 N-day streak`, from `getToday().streak`. If the request fails, show `—` and a Retry.
- Four stage tiles: `New`, `Learning`, `Review`, `Known`.
- `Answered in daily sessions: ✅ C · ❌ W`.
- A **Most missed** list. Each row shows the word, the description and `✗ W · ✓ C`, and links to `/words?open=<wordId>`. When the list is empty, show `No misses yet.`.

**MeaningSummary:** add `First studied <date>` when `firstStudiedDate` is set, and `Graduated <date>` when `graduatedDate` is set. Format both with `formatDate(d, localDate())`.

- [ ] **Step 1: Write the failing tests**
  - `computeStats` over the fixtures gives the exact stage counts, the `mostMissed` order and the cap, and `totals` equal to the sums of `correctCount` and `wrongCount`. With no words, everything is zero and the lists are empty.
  - StatsView (mocked `getToday` returning `streak 3`) shows `🔥 3-day streak` and the tile numbers. Its most-missed row links to `/words?open=<id>`. With an empty list it shows `No misses yet.`.
  - WordsView: an expanded meaning with `firstStudiedDate '2026-10-10'` and `graduatedDate '2026-10-14'` shows both lines (pin the clock with `vi.setSystemTime(new Date(2026, 9, 17))`).
- [ ] **Step 2: Run** `npx vitest run --project unit tests/app/stats.test.ts tests/app/StatsView.test.ts tests/app/WordsView.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(app): statistics screen and per-meaning dates"`

---

### Task 5: Settings screen, voice picker, navigation

**Files:**
- Create: `src/app/voices.ts`, `src/app/settingsApi.ts`, `src/app/views/SettingsView.vue`
- Modify: `src/app/speech.ts` (read the stored voice through `voices.ts`), `src/app/store/words.ts` (`setSettings(s: Settings)`), `src/app/router.ts` (add `/settings`), `src/app/components/NavBar.vue`, `src/app/views/TodayView.vue` (remove the version footer)
- Test: `tests/app/voices.test.ts`, `tests/app/SettingsView.test.ts`, `tests/app/NavBar.test.ts`, `tests/app/TodayView.test.ts` (update)

**Interfaces:**
- Consumes: `PUT /api/settings` (Task 1), `apiJson`, `apiFetch('/api/health')`, `speak`, `wordsState`.
- Produces:
  - `voices.ts`:

```ts
export function englishVoices(synth?: SpeechSynthesis): SpeechSynthesisVoice[]   // lang starts with 'en', sorted by name; [] if unavailable
export function onVoicesChanged(cb: () => void, synth?: SpeechSynthesis): () => void  // addEventListener('voiceschanged'); returns unsubscribe; no-op if unavailable
export function getStoredVoice(storage?: Pick<Storage, 'getItem'>): string | null
export function setStoredVoice(uri: string | null, storage?: Pick<Storage, 'setItem' | 'removeItem'>): void
```

  - `settingsApi.updateSettings(s: Settings): Promise<SettingsResponse>`, exported both as an object and as a named export.
  - `setSettings` replaces `wordsState.settings`. It doesn't bump `mutationSeq`.

**SettingsView behaviour:**
- **Daily session form.**
  - Two fields: "Learning cards per day" (`dailyLearning`) and "Learning queue size" (`queueSize`), both `<input type="number" inputmode="numeric" min=1>` with max 50 and 100 respectively.
  - They're prefilled from `wordsState.settings`.
  - Client-side validation uses the same ranges and must be an integer. The messages are exactly `Learning cards per day must be a whole number from 1 to 50` and `Learning queue size must be a whole number from 1 to 100`.
  - `Save` calls `updateSettings`, then `setSettings`, and shows `Saved`. An API error is shown inline.
  - Helper text: `Changes apply from the next session.`
- **Pronunciation.**
  - A `<select>` with `Device default` (value `''`) plus the `englishVoices()` entries labelled `name (lang)`.
  - It's refreshed through `onVoicesChanged`, and unsubscribed on unmount.
  - Selecting one calls `setStoredVoice`.
  - If the stored URI isn't in the list, the select shows `Device default`. The stored value is kept, because the voice may only be loading late.
  - `Test voice` calls `speak('Hello, this is Gloss')` synchronously in the click handler.
  - If `speechSynthesis` is unavailable, show `Speech isn't available on this device.` and hide the picker.
- **About.** `version <v>`, taken from `/api/health`, and hidden on error.

**NavBar:** the items are `Today`, `Words`, `Practice`, `Stats`, and `⚙︎` (`aria-label="Settings"`). It uses `display: flex; flex-wrap: wrap; gap: 4px`, with item padding `0 10px`.

- [ ] **Step 1: Write the failing tests**
  - voices:
    - `englishVoices` with a fake synth `[ru, en-GB 'B', en-US 'A']` returns `['A', 'B']`.
    - An unavailable synth returns `[]`.
    - `onVoicesChanged` calls the callback on the event and stops after unsubscribe.
    - The stored-voice getters and setters round-trip, and a throwing storage gives `null` with no throw.
    - `setStoredVoice(null)` removes the key.
  - SettingsView (mocked `updateSettings` and `apiFetch`, a fake synth via `vi.stubGlobal('speechSynthesis', …)`):
    - Prefills `10` and `15`.
    - Entering `0` shows the exact daily-learning message and doesn't call `updateSettings`. So does `2.5`. An empty field shows it too.
    - A valid save calls `updateSettings({ dailyLearning: 5, queueSize: 8 })`, then `wordsState.settings` updates and `Saved` shows.
    - Voices are empty at first. After a `voiceschanged` event the options appear.
    - Selecting a voice stores its URI.
    - A stored URI not in the list shows `Device default` selected.
    - `Test voice` calls `speak` once.
    - With speech unavailable, it shows the unavailable copy.
  - NavBar: it renders five links, and the last has `aria-label="Settings"` and `href="/settings"`.
  - TodayView: the version footer is gone. Update the existing test.
- [ ] **Step 2: Run** `npx vitest run --project unit tests/app/voices.test.ts tests/app/SettingsView.test.ts tests/app/NavBar.test.ts tests/app/TodayView.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run build`. Expected: PASS. Then run `npm run dev`, open Settings, change the voice, and tap `Test voice`. Practice tap 🔊 and check it uses the chosen voice.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(app): settings screen, voice picker, navigation"`

---

## Known minor items after M4 (from the final review; none block v1)

**Practice**
- A practice repeat is appended at the end, so it can sit next to another meaning of the same word.
- The card counter's total grows as repeats are added.
- Practice flashcards don't show the multi-meaning note.

**Settings**
- The settings form accepts `5.0` and `1e1` as 5 and 10. These are valid integers, and the server agrees.
- The settings issue mapping is dense.

**Other screens**
- The streak line on Stats has no stale-response guard and has a small layout shift while loading.
- On a 320px-wide screen, the nav wraps to two rows. It fits on one row at 375px.

**Carried from M3**
- When the end of the queue isn't usable, a practice repeat goes to the latest valid slot, not strictly the end.
- A meaning deleted between the read and the batch in `start`/`answer` gives a 500. Retrying recovers.
- No test covers the concurrent-Start race.
- An Access-expiry reload loses a half-typed form.
- A body-less POST without a content type gets a 415 when called directly (curl). The app always sends JSON.

**Device checks still to do on the iPhone**
- In Settings, the voice list fills in and `Test voice` speaks.
- 🔊 in Practice uses the chosen voice.
