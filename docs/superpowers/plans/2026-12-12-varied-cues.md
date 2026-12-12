# Varied prompts and shuffled sessions: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Choose and Write cards show one randomly picked prompt (description, one blanked example, or the translation hint only), and the daily session is shuffled with reviews and learning cards mixed. Each change has its own setting, and both are on by default.

**Spec:** docs/superpowers/specs/2026-12-12-varied-cues-design.md

**Tech stack:** pure rules in `src/shared/rules/`; D1 migration, `SettingsRepository`, zod schema and `SessionService` in the Worker; Vue card components and `SettingsView` in the SPA.

## Global constraints

- Layering per AGENTS.md: SQL only in repositories, no business rules in routes or Vue components (they call the rules).
- Rules stay pure. Randomness comes in as an `rng: () => number` argument, like `chooseOptions`.
- Migration `0004` only adds columns (`/add-migration`). No rename or drop.
- With `shuffleSession: false` the plan order is exactly today's, and with `varyPrompt: false` the cards render exactly as today. Existing tests for today's behaviour stay and run with the settings off.
- Flashcards don't change.
- Work on `development`, commit per task, don't push.

## Review focus

1. **A prompt that gives the answer away.** An `example` variant must only use examples that `blankExamples` changed. Check multi-word forms, `Also accept` forms, and an example where only some occurrences match.
2. **A translation-only card that silently voids the answer.** On the `translation` variant, the hint text must be plain prompt text, not the chip that emits `hint`. Write's translation hint must be dropped there (2 hints), and a correct answer must emit `usedHint: false`.
3. **Shuffle changing *which* cards are picked.** Selection, promotion, the `dailyLearning` cap and `setLastAsked` writes must match the unshuffled plan. Only the order may differ. No two same-word items may be adjacent when an arrangement exists.
4. **The existing settings row after the migration.** It must read `true`/`true`, and `/api/health` and the CLI must be unaffected.
5. **A boolean round trip through SQLite.** `0`/`1` ↔ `false`/`true` in the mapper. Zod must reject `"true"`, `1` and a missing field.

---

### Task 1: rule `pickPrompt`

**Files:**
- Create: `src/shared/rules/prompt.ts`
- Create: `tests/shared/rules/prompt.test.ts`

**Interface produced:**
```ts
export type PromptVariant =
  | { kind: 'description' }
  | { kind: 'example'; text: string }          // already blanked
  | { kind: 'translation'; hints: string[] }
export function promptVariants(meaning: Meaning, forms: string[]): PromptVariant[]   // all usable variants, description first
export function pickPrompt(meaning: Meaning, forms: string[], rng: () => number): PromptVariant
```
`example` variants: one per example whose `blankExamples` output contains `BLANK` and differs from the input. `translation`: one variant if `translationHints(description)` is non-empty (trimmed, empty hints dropped). `pickPrompt` first picks a kind uniformly among the available kinds (`description`, `example` if any, `translation` if any), then picks an example uniformly when the kind is `example`.

- [ ] **Step 1: Failing tests** in `tests/shared/rules/prompt.test.ts` (use `meaning()` from `../factories`):
  - `description only when there are no examples or hints`: `promptVariants` → `[{kind:'description'}]`; `pickPrompt` with any rng → description.
  - `offers each blanked example`: examples `['She was reluctant to go.', 'A reluctant smile.']`, forms `['reluctant']` → two `example` variants with `______` in place of the word.
  - `skips an example the word cannot be blanked in`: examples `['He ran away.']`, forms `['run']` → no `example` variant.
  - `offers translation when the description has a hint`: `'unwilling [неохочий] to act'` → `{kind:'translation', hints:['неохочий']}`; two hints → both, in order.
  - `picks kinds uniformly`: description + 3 examples + translation; `rng` returning `0`, `0.5` and `0.99` → description, example, translation (the kind is picked first, so three examples don't triple the example odds).
  - `picks the example with a second rng call`: rng sequence `[0.5, 0.7]` with 3 examples → the third example.
- [ ] **Step 2: Run** `npx vitest run --project unit tests/shared/rules/prompt.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** with `blankExamples`, `translationHints` and `BLANK`.
- [ ] **Step 4: Run** the same command: PASS. Then `npm test`: all pass.
- [ ] **Step 5: Commit** `feat(shared): pick a varied card prompt`

### Task 2: settings columns, API and type

**Files:**
- Create: `migrations/0004_settings_variety.sql`:
  ```sql
  ALTER TABLE settings ADD COLUMN shuffle_session INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE settings ADD COLUMN vary_prompt INTEGER NOT NULL DEFAULT 1;
  ```
- Modify: `src/shared/types.ts`: `Settings { dailyLearning; queueSize; shuffleSession: boolean; varyPrompt: boolean }`
- Modify: `src/worker/repositories/settings.ts`: select and update the two columns, mapping `0/1` ↔ booleans (or via `mappers.ts` if a settings mapper is added there).
- Modify: `src/worker/validation.ts`: `settingsSchema` adds `shuffleSession: z.boolean(), varyPrompt: z.boolean()` (both required).
- Modify: every `Settings` literal in `tests/` and `src/` that `npm run typecheck` flags (store, SessionView, PracticeView, WordsView, WordEditView, SettingsView tests, `tests/shared/rules/plan.test.ts`, and the `settings` constant in `tests/worker/settings-api.test.ts`). Add `shuffleSession: false, varyPrompt: false` to plan and app fixtures so their behaviour stays as it is today.
- Modify: `tests/worker/settings-api.test.ts`, `tests/worker/schema.test.ts`.

- [ ] **Step 1: Failing tests:**
  - `schema.test.ts` › `settings row defaults both variety switches on`: `SELECT shuffle_session, vary_prompt FROM settings WHERE id = 1` → `{1, 1}`.
  - `settings-api.test.ts` › `bootstrap returns the variety switches, on by default` → `settings` includes `shuffleSession: true, varyPrompt: true`.
  - `settings-api.test.ts` › `saves the variety switches`: PUT with both `false` → response and the next bootstrap show `false`; PUT with both `true` again → `true`.
  - `settings-api.test.ts` › `rejects missing or non-boolean switches`: missing `varyPrompt` → 400 `validation`; `shuffleSession: 1` → 400; `shuffleSession: "true"` → 400.
  - Update the existing `saves settings…` test bodies to include both fields.
- [ ] **Step 2: Run** `npx vitest run --project worker tests/worker/settings-api.test.ts tests/worker/schema.test.ts`. Expected: FAIL (no such column / missing fields).
- [ ] **Step 3: Implement** the migration, type, repository and schema. Fix fixtures until `npm run typecheck` is clean.
- [ ] **Step 4: Run** the same command: PASS. Then `npm test` and `npm run typecheck`: all pass, no errors.
- [ ] **Step 5: Commit** `feat(worker): settings for shuffled sessions and varied prompts`

### Task 3: shuffle the daily plan

**Files:**
- Modify: `src/shared/rules/plan.ts`: `buildDailyPlan(meanings, settings, today, rng: () => number)`. When `settings.shuffleSession` is true, Fisher–Yates-shuffle the combined `[...reviewItems, ...learningItems]` with `rng`, then `spreadSameWord`. When false, keep the order exactly as now. Move the `shuffle` helper from `choose.ts` into a shared `src/shared/rules/shuffle.ts` and use it in both.
- Modify: `src/worker/services/session.ts`: pass `Math.random` in `today()` (preview, which only counts) and `start()`.
- Modify: `tests/shared/rules/plan.test.ts`: existing calls pass `lcg(1)` with `shuffleSession: false` in `settings`.
- Modify: `tests/shared/rules/choose.test.ts` only if the import moves break it.

- [ ] **Step 1: Failing tests** in `plan.test.ts`, `describe('shuffled plan')`, with `{ ...settings, shuffleSession: true }`:
  - `same promote list and same item set as unshuffled`: a fixture with 5 due reviews, 6 learning meanings, 2 new and `dailyLearning: 4` → `promote` equal; items sorted by `meaningId` equal (kinds and modes included).
  - `mixes reviews with learning`: with a fixed `lcg(7)`, at least one `learning`/`intro` item comes before the last `review` item. (Pick a seed where this holds and assert the exact `meaningId` order, so the test is deterministic.)
  - `different seeds give different orders`: `lcg(1)` vs `lcg(2)` on 10+ items → orders differ.
  - `never puts two meanings of one word next to each other`: a word with 3 meanings among 8 items, 20 seeds → `noAdjacent` holds for each.
  - `unshuffled order is unchanged`: the existing ordering tests stay green with `shuffleSession: false` (no new assertion needed, but run them).
- [ ] **Step 2: Run** `npx vitest run --project unit tests/shared/rules/plan.test.ts`. Expected: FAIL (order equals the unshuffled order).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Worker test** in `tests/worker/session-api.test.ts` › `start stores the same items whether shuffled or not`: seed a few words, set `shuffleSession: false` via PUT, start on day A and record the item ids. On a fresh DB with `shuffleSession: true`, start on day A → the same set of `meaningId`s. Run `npx vitest run --project worker tests/worker/session-api.test.ts`: PASS.
- [ ] **Step 5: Run** `npm test`: all pass.
- [ ] **Step 6: Commit** `feat(shared): shuffle the daily session and mix reviews with learning`

### Task 4: settings switches in the UI

**Files:**
- Modify: `src/app/views/SettingsView.vue`: two checkboxes in the "Daily session" form, `name="shuffleSession"` (label "Shuffle the daily session") and `name="varyPrompt"` (label "Vary the card prompt"), prefilled from `wordsState.settings`, sent with Save, and clearing `saved` on change.
- Modify: `src/app/settingsApi.ts` only if its parameter type isn't `Settings`.
- Modify: `tests/app/SettingsView.test.ts`.

- [ ] **Step 1: Failing tests:**
  - `prefills the variety switches`: settings with `shuffleSession: true, varyPrompt: false` → the checkboxes are checked and unchecked.
  - `saves the switches with the numbers`: untick shuffle, tick vary, Save → `updateSettings` called with `{ dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: true }`, and the store is updated.
  - `toggling a switch hides "Saved"`.
- [ ] **Step 2: Run** `npx vitest run --project unit tests/app/SettingsView.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command: PASS. Then `npm test`: all pass.
- [ ] **Step 5: Commit** `feat(app): switches for shuffled sessions and varied prompts`

### Task 5: cards render the picked prompt

**Files:**
- Modify: `src/app/components/cards/CardPrompt.vue`: new optional prop `variant?: PromptVariant` (default `{ kind: 'description' }`).
  - `description`: as now.
  - `example`: only `variant.text` in the examples list, with no description paragraph.
  - `translation`: the hints as plain text (class `translation-prompt`, joined with `, `), with no chips and no examples.
- Modify: `src/app/components/cards/ChooseCard.vue` and `WriteCard.vue`: new optional props `varyPrompt?: boolean` and `rng?: () => number`. At setup, `variant = varyPrompt ? pickPrompt(meaning, acceptedForms(word), rng ?? Math.random) : { kind: 'description' }`, passed to `CardPrompt`. In `WriteCard`, when the variant is `translation`, `maxHints` is 2 and the translation hint line never shows.
- Modify: `tests/app/cards.test.ts`.

- [ ] **Step 1: Failing tests** in `cards.test.ts`:
  - `CardPrompt › example variant shows only that example`: the description text is absent, the blanked example is present, and the word itself is absent.
  - `CardPrompt › translation variant shows the hint as plain text`: `.translation-prompt` has `неохочий`, there is no `.chip` and no description, and nothing is emitted.
  - `WriteCard › translation prompt offers two hints and counts a correct answer`: `varyPrompt` with an rng giving `translation` → after 2 hints the button is disabled; a fresh card answered correctly without hints emits `usedHint: false`.
  - `ChooseCard › varyPrompt false keeps the description`: the existing markup is unchanged.
  - `WriteCard › varyPrompt picks with the given rng`: rng `() => 0` → description; rng giving `example` → example only.
- [ ] **Step 2: Run** `npx vitest run --project unit tests/app/cards.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command: PASS. Then `npm test`: all pass.
- [ ] **Step 5: Commit** `feat(app): cards show a varied prompt`

### Task 6: wire the setting into the session and practice

**Files:**
- Modify: `src/app/views/SessionView.vue` and `PracticeView.vue`: pass `:vary-prompt="wordsState.settings?.varyPrompt ?? false"` to `ChooseCard` and `WriteCard`. Practice also passes its existing `rng` to `WriteCard`. FlashCard is untouched.
- Modify: `tests/app/SessionView.test.ts`, `tests/app/PracticeView.test.ts`.

- [ ] **Step 1: Failing tests:**
  - `SessionView › passes varyPrompt from settings to the card`: bootstrap with `varyPrompt: true` → the mounted `WriteCard`/`ChooseCard` has prop `varyPrompt === true`; with `false` → `false`.
  - `PracticeView › passes varyPrompt from settings to the card`: same check.
- [ ] **Step 2: Run** `npx vitest run --project unit tests/app/SessionView.test.ts tests/app/PracticeView.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command: PASS. Then `npm test`: all pass.
- [ ] **Step 5: Commit** `feat(app): apply the varied-prompt setting in sessions and practice`

### Task 7: specs

**Files:**
- Modify: `PRODUCT_SPEC.md`:
  - §4: a "Prompt" subsection with the three variants, when each is available, that every variant counts, and the 2-hint rule on translation cards.
  - §6: the shuffled order with reviews mixed in, and a note that two meanings of one word are still never back-to-back.
  - §10: the two settings, on by default.
- Modify: `ARCHITECTURE_SPEC.md`: the `settings` table columns, the `PUT /api/settings` fields, the `buildDailyPlan(…, rng)` signature, and `pickPrompt` in the rules table.

- [ ] **Step 1: Edit** the specs to match what was built.
- [ ] **Step 2: Commit** `docs: varied prompts and shuffled sessions in specs`

### Finish

- [ ] `/verify` (test, typecheck, build), reporting the real output.
- [ ] `gloss-reviewer` on `origin/development..HEAD`. Fix Critical and Important findings test first, and list deferred ones for the owner.
- [ ] Remind the owner to apply migration `0004` locally (`npx wrangler d1 migrations apply gloss-prod --local`) for `npm run dev`. The remote migration is theirs to run.
