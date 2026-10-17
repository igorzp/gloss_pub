# M1 — Shared Rules Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The pure TypeScript rules that both the Vue app and the Worker use: answer checking, typo detection, blanking, hints, distractors, progression and daily-plan building, all fully unit-tested.

**Architecture:** `src/shared/rules/` holds pure functions with no I/O, no `Date.now()` and no randomness unless a function takes an `rng` parameter. Dates are `YYYY-MM-DD` strings. Each file owns one rule area. Tests are table-driven in `tests/shared/rules/`.

**Tech Stack:** TypeScript (strict), Vitest.

**Spec:** [ARCHITECTURE_SPEC.md](../../../ARCHITECTURE_SPEC.md) §4, §4.1, §6. Rules source: [PRODUCT_SPEC.md](../../../PRODUCT_SPEC.md) §3–§6.

**Prerequisite:** M0 Task 1 (scaffold and Vitest `unit` project) is done. The rest of M0 isn't needed, so this plan can run in parallel with M0 Tasks 2–6.

## Global Constraints

- No imports from `vue`, `hono`, D1 or the browser in `src/shared/`.
- Constants (in `src/shared/rules/constants.ts`):
  - `REVIEW_INTERVALS = [1, 3, 7, 14, 30]`
  - `KNOWN_INTERVAL = 90`
  - `MAX_REVIEWS_PER_DAY = 30`
  - `LEVEL_TARGET = 2`
  - `ALMOST_MIN_LENGTH = 4`
  - `BLANK = '______'` (6 underscores)
- Settings defaults: `dailyLearning = 10`, `queueSize = 15`.
- "At most one counted correct per meaning per day" is checked with `progress.lastCountedDate === today`.
- A hint (any Write hint, or the translation hint in Choose) turns a correct answer into a non-counting one.

## Review Focus

1. **Words with regex-special or punctuation characters** (`o'clock`, `well-being`, `C++`, `a.m.`): blanking and checking must not throw, and must match the whole form. Pinned in Task 2 and Task 3.
2. **Answer typed in the wrong keyboard layout** (Cyrillic `банк` for `bank`): the result is `wrong`, with no crash and no false "almost". Pinned in Task 3.
3. **Unbalanced brackets in a description** (`hesitant [неохочий`): treated as plain text, with no hint parsed and nothing lost. Pinned in Task 2.
4. **Short words** (fewer than 4 letters) with one typo (`cat` → `cut`): `wrong`, not `almost`. Pinned in Task 3.
5. **Empty or whitespace-only answer:** `wrong`. It must never match a word with an empty also-accept entry (for example from a trailing comma). Pinned in Task 3.

---

### Task 1: Domain types, constants, dates, test factories

**Files:**
- Create: `src/shared/types.ts`, `src/shared/rules/constants.ts`, `src/shared/rules/dates.ts`
- Create: `tests/shared/factories.ts`
- Test: `tests/shared/rules/dates.test.ts`

**Interfaces:**
- Produces, in `types.ts`:

```ts
export type LocalDate = string // 'YYYY-MM-DD'
export type PartOfSpeech = 'noun' | 'verb' | 'adjective' | 'adverb' | 'phrase' | 'other'
export type Stage = 'new' | 'learning' | 'review' | 'known'
export interface Progress {
  stage: Stage
  level: 1 | 2 | null            // set while learning
  levelCorrect: number
  reviewStep: number | null      // 0..4 index into REVIEW_INTERVALS while in review
  dueDate: LocalDate | null
  lastCountedDate: LocalDate | null
  learnNextAt: string | null     // ISO timestamp
  enteredLearningDate: LocalDate | null
  lastAskedDate: LocalDate | null
  firstStudiedDate: LocalDate | null
  graduatedDate: LocalDate | null
  correctCount: number
  wrongCount: number
}
export interface Meaning {
  id: number; wordId: number; position: number
  partOfSpeech: PartOfSpeech | null
  description: string; examples: string[]; alsoAccept: string[]
  createdAt: string; progress: Progress
}
export interface Word { id: number; text: string; createdAt: string; meanings: Meaning[] }
export interface Settings { dailyLearning: number; queueSize: number }
export type AnswerResult = 'correct' | 'almost' | 'wrong'
export type CardMode = 'choose' | 'write'
```

- Produces, in `dates.ts`: `addDays(d: LocalDate, n: number): LocalDate` and `isLocalDate(s: string): boolean`. Both use UTC arithmetic on the date only.
- Produces, in `tests/shared/factories.ts`: `newProgress(overrides?: Partial<Progress>): Progress` (stage `'new'`, counts 0, everything else `null`), `meaning(overrides?: Partial<Meaning> & { progress?: Partial<Progress> }): Meaning` (auto-increment `id`; `wordId` defaults to `id`) and `word(text: string, meanings: Meaning[]): Word` (sets each meaning's `wordId` to the word's id).

- [ ] **Step 1: Write the failing test**
  - `addDays('2026-10-17', 1) === '2026-10-18'`
  - `addDays('2026-12-31', 1) === '2027-01-01'`
  - `addDays('2028-02-28', 1) === '2028-02-29'`
  - `addDays('2026-03-28', 30) === '2026-04-27'`
  - `isLocalDate('2026-10-17')` is true
  - `isLocalDate('2026-13-01')`, `isLocalDate('17-10-2026')` and `isLocalDate('')` are false
- [ ] **Step 2: Run** `npx vitest run tests/shared/rules/dates.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `types.ts`, `constants.ts`, `dates.ts` and `factories.ts`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(rules): domain types, constants, date helpers"`

---

### Task 2: Card text (hints, blanking, write hints)

**Files:**
- Create: `src/shared/rules/hints.ts`, `src/shared/rules/blank.ts`
- Test: `tests/shared/rules/hints.test.ts`, `tests/shared/rules/blank.test.ts`

**Interfaces:**
- Consumes: `BLANK` (Task 1).
- Produces:
  - `type DescriptionSegment = { kind: 'text' | 'hint'; text: string }`
  - `splitDescription(desc: string): DescriptionSegment[]`. Only a `[` with a matching `]` and non-empty content is a hint. The hint's `text` excludes the brackets.
  - `translationHints(desc: string): string[]`
  - `stripHints(desc: string): string`. Removes hints and collapses the leftover double spaces.
  - `writeHints(word: string, desc: string): { firstLetter: string; lengthPattern: string; translation: string | null }`. `lengthPattern`: the first character as typed, then each further character mapped (letter → `_`, any other character kept), all joined by single spaces. `translation` is `translationHints(desc).join(', ')`, or `null` if there are none.
  - `blankExamples(examples: string[], forms: string[]): string[]`. Each form matches case-insensitively as a whole word: not preceded or followed by a Unicode letter or digit. Regex-escape the forms, try longer forms first, and ignore empty or whitespace-only forms.

- [ ] **Step 1: Write the failing tests**
  - `splitDescription('unwilling and hesitant [неохочий] to do something')` → `[{text,'unwilling and hesitant '},{hint,'неохочий'},{text,' to do something'}]`
  - `translationHints('a [x] b [y]')` → `['x','y']`
  - `translationHints('hesitant [неохочий')` → `[]`, and `splitDescription` of the same string → one text segment equal to the input
  - `translationHints('empty [] here')` → `[]`
  - `stripHints('unwilling [неохочий] to act')` → `'unwilling to act'`
  - `writeHints('reluctant', 'unwilling [неохочий]')` → `{ firstLetter: 'r', lengthPattern: 'r _ _ _ _ _ _ _ _', translation: 'неохочий' }`
  - `writeHints('give up', 'stop').lengthPattern` → `'g _ _ _   _ _'`, and `.translation` → `null`
  - `blankExamples(['She was reluctant to leave.'], ['reluctant'])` → `['She was ______ to leave.']`
  - `blankExamples(['Reluctantly, she left. Reluctant!'], ['reluctant','reluctantly'])` → `['______, she left. ______!']`
  - `blankExamples(['The banker went to the bank.'], ['bank'])` → `['The banker went to the ______.']`
  - `blankExamples(["It's five o'clock."], ["o'clock"])` → `["It's five ______."]`
  - `blankExamples(['Their well-being matters.'], ['well-being'])` → `['Their ______ matters.']`
  - `blankExamples(['I love C++ a lot.'], ['C++'])` → `['I love ______ a lot.']` (no throw)
  - `blankExamples(['He gave up.'], ['give up', 'gave up', ''])` → `['He ______.']`
- [ ] **Step 2: Run** `npx vitest run tests/shared/rules/hints.test.ts tests/shared/rules/blank.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `hints.ts` and `blank.ts`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(rules): description hints, write hints, example blanking"`

---

### Task 3: Answer checking

**Files:**
- Create: `src/shared/rules/normalize.ts`, `src/shared/rules/typo.ts`, `src/shared/rules/check.ts`
- Test: `tests/shared/rules/normalize.test.ts`, `tests/shared/rules/typo.test.ts`, `tests/shared/rules/check.test.ts`

**Interfaces:**
- Consumes: `Meaning`, `Word` (Task 1). `ALMOST_MIN_LENGTH` (Task 1).
- Produces:
  - `normalizeAnswer(raw: string, opts?: { stripTo?: boolean }): string`: lowercase; trim; collapse runs of whitespace to one space; map `’ ‘ ʼ ′` to `'`; when `stripTo`, remove one leading `to `.
  - `isOneEdit(a: string, b: string): boolean`: true when exactly one insertion, deletion, substitution or adjacent transposition turns `a` into `b`. Identical strings → false.
  - `acceptedForms(word: Word, meaning: Meaning): string[]`: `[word.text, ...meaning.alsoAccept]`, with empty entries dropped.
  - `type CheckResult = { kind: 'correct' } | { kind: 'almost'; expected: string } | { kind: 'another-word'; wordId: number } | { kind: 'wrong'; expected: string }`
  - `checkWritten(raw: string, target: Meaning, words: Word[]): CheckResult`. The order of checks:
    1. If the normalized answer is empty → `wrong`.
    2. If it equals any normalized accepted form of the target → `correct`.
    3. If it equals the normalized text or any also-accept form of a **different** word → `another-word`.
    4. If the target word's normalized text has at least `ALMOST_MIN_LENGTH` characters and `isOneEdit` matches any accepted form with at least `ALMOST_MIN_LENGTH` characters → `almost`.
    5. Otherwise → `wrong`.

    `stripTo` applies to the answer and the target forms when `target.partOfSpeech === 'verb'`. For another word, it applies when that word has any verb meaning. `expected` is the target `word.text`.
  - `checkChoice(chosenWordId: number, target: Meaning): AnswerResult`: `'correct'` if `chosenWordId === target.wordId`, otherwise `'wrong'`.
  - `toAnswerResult(r: CheckResult): AnswerResult | null`: `null` for `another-word`, since the user retries and nothing is sent.

- [ ] **Step 1: Write the failing tests**

normalize:
  - `normalizeAnswer('  Hello   World ')` → `'hello world'`
  - `normalizeAnswer('don’t')` → `"don't"`
  - `normalizeAnswer('to abandon', { stripTo: true })` → `'abandon'`
  - `normalizeAnswer('to abandon')` → `'to abandon'`
  - `normalizeAnswer('tomato', { stripTo: true })` → `'tomato'`

typo:
  - `isOneEdit('reluctant','reluctnt')`, `('reluctant','reluctants')`, `('reluctant','reluctent')` and `('reluctant','relucatnt')` → true
  - `isOneEdit('reluctant','reluctant')` → false
  - `isOneEdit('reluctant','relcutnat')` → false

check: build words `bank` (noun meanings ×2), `abandon` (one verb meaning), `reluctant` (alsoAccept `['reluctantly']`), `cat`, `band`.
  - `'Bank'` → correct
  - `' to abandon '` vs abandon → correct
  - `'reluctantly'` → correct
  - `'reluctnt'` → `{ kind: 'almost', expected: 'reluctant' }`
  - `'cut'` vs cat → `{ kind: 'wrong', expected: 'cat' }` (short word)
  - `'band'` vs bank → `{ kind: 'another-word', wordId: band.id }` (another word wins over almost)
  - `'банк'` vs bank → wrong
  - `'   '` vs bank → wrong
  - target with `alsoAccept: ['']` and answer `''` → wrong
  - `"o’clock"` vs word `o'clock` → correct
  - `checkChoice(bank.id, bankMeaning1)` → `'correct'`, and `checkChoice(cat.id, bankMeaning1)` → `'wrong'`
  - `toAnswerResult({ kind: 'another-word', wordId: 1 })` → `null`, and `toAnswerResult({ kind: 'almost', expected: 'x' })` → `'almost'`
- [ ] **Step 2: Run** `npx vitest run tests/shared/rules/normalize.test.ts tests/shared/rules/typo.test.ts tests/shared/rules/check.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `normalize.ts`, `typo.ts` and `check.ts`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(rules): answer normalization, typo detection, answer checking"`

---

### Task 4: Choose-mode options

**Files:**
- Create: `src/shared/rules/choose.ts`
- Test: `tests/shared/rules/choose.test.ts`

**Interfaces:**
- Consumes: `Meaning`, `Word` (Task 1).
- Produces:
  - `canChoose(words: Word[]): boolean`: true when there are at least 4 words.
  - `chooseOptions(target: Meaning, words: Word[], rng: () => number): Word[] | null`. Returns `null` when `!canChoose(words)`. Otherwise it returns 4 distinct words in shuffled order: the target's word, plus 3 others. Distractors come first from words with a meaning whose `partOfSpeech` equals the target's (only when the target's isn't `null`), then from the rest. Picks within each pool are random via `rng`.

- [ ] **Step 1: Write the failing tests** (with a seeded `rng`, for example a simple LCG in the test file)
  - With 3 words → `null`, and `canChoose` is false
  - With 10 words, 5 of them nouns, and a noun target → 4 distinct ids, including the target's `wordId`, and all 3 distractors are nouns
  - A target with a 2-meaning word (`bank`) and 4 words total → the result contains `bank` exactly once
  - Only 1 other noun available → 1 noun distractor and 2 others
  - The same `rng` seed gives the same output, and running 50 seeds puts the correct option in each of the 4 positions at least once
- [ ] **Step 2: Run** `npx vitest run tests/shared/rules/choose.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `choose.ts`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(rules): choose-mode options with part-of-speech distractors"`

---

### Task 5: Progression (`applyAnswer`)

**Files:**
- Create: `src/shared/rules/progression.ts`
- Test: `tests/shared/rules/progression.test.ts`

**Interfaces:**
- Consumes: `Progress`, `AnswerResult`, `LocalDate`, the constants, and `addDays` (Task 1).
- Produces: `applyAnswer(p: Progress, a: { result: AnswerResult; usedHint: boolean }, today: LocalDate): { progress: Progress; counted: boolean }`. The input is never mutated. It throws for `stage === 'new'`.

Rules (ARCHITECTURE_SPEC §4.1). "Effective correct" = `result === 'correct' && !usedHint`. "Countable" = effective correct and `p.lastCountedDate !== today`.

| Stage | Countable correct | Effective correct, already counted today | Almost, or correct with hint | Wrong |
|---|---|---|---|---|
| learning L1 | `levelCorrect+1`; at 2 → `level 2`, `levelCorrect 0` | no change | no change | `levelCorrect 0` |
| learning L2 | `levelCorrect+1`; at 2 → `stage review, reviewStep 0, dueDate today+1, level null, levelCorrect 0, graduatedDate today` | no change | no change | `levelCorrect 0` |
| review step i<4 | `reviewStep i+1`, `dueDate today+REVIEW_INTERVALS[i+1]` | no change | `dueDate today+1` | → learning |
| review step 4 | `stage known, reviewStep null, dueDate today+90` | no change | `dueDate today+1` | → learning |
| known | `dueDate today+90` | no change | `dueDate today+1` | → learning |

- "→ learning" = `stage learning, level 2, levelCorrect 0, reviewStep null, dueDate null, enteredLearningDate today`.
- Always: `firstStudiedDate ??= today`.
- Effective correct → `correctCount+1`. Wrong → `wrongCount+1`. Almost and hinted answers change neither.
- Countable → `lastCountedDate = today`.
- `counted` is true for a countable correct or a wrong answer, and false otherwise.

- [ ] **Step 1: Write the failing tests** (one per table cell, plus a full walk). Use `today = '2026-10-17'`.
  - L1 `levelCorrect 0` + correct → `levelCorrect 1`, `counted true`, `lastCountedDate today`
  - L1 `levelCorrect 1` + correct → `level 2`, `levelCorrect 0`
  - L1 `levelCorrect 1`, `lastCountedDate today` + correct → unchanged level and count, `counted false`, `correctCount +1`
  - L2 `levelCorrect 1` + correct → `stage 'review'`, `reviewStep 0`, `dueDate '2026-10-18'`, `graduatedDate today`
  - L2 `levelCorrect 1` + wrong → `level 2`, `levelCorrect 0`, `wrongCount +1`, `counted true`
  - L1 + correct with `usedHint` → no change in level or count, `counted false`, `correctCount` unchanged
  - L1 + almost → no change, `counted false`
  - review step 0 + correct → step 1, due `'2026-10-20'`
  - review step 3 + correct → step 4, due `'2026-11-16'`
  - review step 4 + correct → `stage 'known'`, `reviewStep null`, due `'2027-01-15'`
  - known + correct → due `'2027-01-15'`
  - review step 2 + almost → step 2, due `'2026-10-18'`
  - known + correct with hint → due `'2026-10-18'`
  - review step 2 + wrong → `stage 'learning'`, `level 2`, `levelCorrect 0`, `reviewStep null`, `dueDate null`, `enteredLearningDate today`
  - `firstStudiedDate` is set on the first answer and kept on later ones
  - stage `'new'` → throws
  - **Walk:** from L1, answer correct on days D, D+1, D+2, D+3 → it reaches review on D+3. Answering twice on the same day never advances it twice.
- [ ] **Step 2: Run** `npx vitest run tests/shared/rules/progression.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `progression.ts`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(rules): progression state machine"`

---

### Task 6: Daily plan (`buildDailyPlan`)

**Files:**
- Create: `src/shared/rules/plan.ts`
- Test: `tests/shared/rules/plan.test.ts`

**Interfaces:**
- Consumes: `Meaning`, `Settings`, `LocalDate`, `CardMode`, `MAX_REVIEWS_PER_DAY` (Task 1); `canChoose` (Task 4) is applied to the words derived from the meanings, by counting distinct `wordId`s ≥ 4.
- Produces:
  - `type PlanItemKind = 'review' | 'learning' | 'intro'`
  - `interface PlanItem { meaningId: number; wordId: number; kind: PlanItemKind; mode: CardMode }`
  - `buildDailyPlan(meanings: Meaning[], settings: Settings, today: LocalDate): { promote: number[]; items: PlanItem[] }`. `promote` lists the ids of New meanings moved into Learning, which the service persists. The function itself mutates nothing.

Algorithm (ARCHITECTURE_SPEC §6):
1. **Promote:** while (learning count + promoted) < `queueSize`, take the next New meaning, ordered by `learnNextAt` descending (non-null first), then `createdAt` ascending, then `id` ascending.
2. **Reviews:** stage `review` or `known` with `dueDate <= today`, ordered by `dueDate` ascending then `id`, taking up to 30. `kind 'review'`, `mode 'write'`.
3. **Learning**, up to `dailyLearning`, over the current Learning meanings plus the promoted ones (promoted count as `level 1`, never studied):
   - First, never-studied ones (`firstStudiedDate === null`), ordered by `enteredLearningDate` ascending (promoted = today, so last), then `id`. These are `kind 'intro'`, `mode 'choose'`.
   - Then the rest, ordered by `lastAskedDate` ascending with nulls first, then `enteredLearningDate`, then `id`. `kind 'learning'`; L1 → `'choose'`, L2 → `'write'`.
   - If fewer than 4 distinct words exist, every `'choose'` becomes `'write'`.
4. **Order:** reviews, then learning. Then a single pass: when an item has the same `wordId` as the previous item, swap it with the nearest later item that has a different `wordId`. If there's none, leave it.

- [ ] **Step 1: Write the failing tests** (`today = '2026-10-17'`, settings `{ dailyLearning: 10, queueSize: 15 }` unless stated)
  - `empty input → { promote: [], items: [] }`
  - `promotes up to queue size`: 12 learning + 5 new → `promote` has the 3 oldest new by `createdAt`
  - `learn next goes first`: of 5 new, the one with `learnNextAt` set (and the newest of two with it set) is promoted first
  - `review cap`: 35 due reviews → 30 review items, the oldest `dueDate`s, and not-yet-due ones excluded
  - `reviews before learning, all review mode 'write'`
  - `intro always included`: 15 learning (all studied, `lastAskedDate` set) + `queueSize 18` + 3 new → the 3 promoted appear as `kind 'intro'`, `mode 'choose'`, and the total learning items is 10
  - `rotation`: 15 studied learning meanings, ids 1–15, with `lastAskedDate` = `'2026-10-16'` for ids 1–10 and `'2026-10-15'` for ids 11–15 → the picked learning ids include all of 11–15
  - `level picks mode`: L1 → `'choose'`, L2 → `'write'`
  - `fewer than 4 words → choose becomes write`
  - `no same-word adjacency`: two due meanings of `bank` plus one of `cat` → no consecutive items share a `wordId`
  - `adjacency impossible`: only two meanings of `bank` → both kept, in order
  - `promote is not reflected as mutation`: the input meanings keep stage `'new'` after the call
- [ ] **Step 2: Run** `npx vitest run tests/shared/rules/plan.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `plan.ts`.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all PASS.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(rules): daily plan builder"`
