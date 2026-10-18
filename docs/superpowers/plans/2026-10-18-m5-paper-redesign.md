# M5 — Paper Redesign and Tap Feedback Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle every screen in the owner-approved "Paper" look, in light and dark, and make every tap that waits on the server visibly busy, with a 15 s request timeout.

**Architecture:**
- **One global stylesheet** holds the theme: `src/app/theme.css`, imported in `main.ts`. It defines colour tokens as CSS custom properties on `:root`, overrides them under `prefers-color-scheme: dark`, and adds the base button, input and card classes. Components use `var(--…)` only and never hard-code colours.
- **Small shared components** carry the repeated pieces, so every screen looks the same:
  - `BusyButton`, `Skeleton`, `PillGroup`, `NumberStepper` and `FlipCard`.
  - `TabBar` and `StudyHeader`, coordinated by a tiny reactive `chrome` store that says when a study run is in progress.
- **The only behaviour change** is a timeout in `apiFetch`, mapped to `ApiError('network')`. Everything else is markup and CSS, plus a few pure helpers (`progressLine`, `showAddCard`, `stageTone`) that are unit-tested.

**Tech Stack:** Vue 3 SFCs + vue-router, plain CSS (no framework, no web fonts), Vitest `unit` project (jsdom + `@vue/test-utils`).

**Spec:** [docs/superpowers/specs/2026-10-18-paper-redesign-design.md](../specs/2026-10-18-paper-redesign-design.md). Executors read the spec first. Its tables of colours, labels and copy are the source of truth, and this plan does not repeat them.

## Global Constraints

- No changes under `src/worker/`, `src/shared/` (except importing from it), `migrations/`, or the API shapes.
- No new `dependencies` or `devDependencies` in `package.json`. No web fonts, CSS framework or UI library.
- Colours come only from the tokens in `theme.css`. Light tokens are exactly the spec's table (`--paper #faf6ef`, `--card #ffffff`, `--line #ebe3d6`, `--ink #2b2622`, `--ink-soft #5d544b`, `--muted #8a7f72`, `--accent #c4572f`, `--track #efe7da`) plus the stage and result colours from the spec.
- Dark mode follows the system only (`prefers-color-scheme: dark`). There is no in-app toggle.
- Fonts:
  - UI: `-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`.
  - Serif: `ui-serif, 'New York', Georgia, serif`. Use it for words, descriptions, examples, screen titles and big numbers.
- The existing UI rules still hold:
  - inputs at 16px or more;
  - tap targets of at least 44×44 px;
  - autocorrect off on answer and word fields;
  - content `max-width: 640px`;
  - `speak()` is only called synchronously in a tap handler.
- Every animation has a `@media (prefers-reduced-motion: reduce)` override that removes the motion.
- WCAG AA contrast for text in both themes.
- Busy labels are exactly:
  - "Starting…" for Today Start;
  - "Saving…" for the Save buttons and the slow Next;
  - "Deleting…" for every Delete;
  - "Adding…" for Learn next;
  - "Retrying…" for every Retry.
- The slow-save line reads exactly "Saving your answer…". It appears after **1000 ms** of `pending`.
- The request timeout is **15000 ms**.
- Agents commit to `development` only and push only when the owner asks.
- After every task, run `npm test` and `npm run typecheck`. Both must pass.

## Review Focus

1. **A timeout during an answer save, then Retry:** the Retry must re-send the same answer `id` (idempotent), and Next must stay disabled until the save succeeds. → Task 7, test `timeout then Retry reuses the id`.
2. **Double or triple taps on a busy button** (the owner's actual behaviour) must send exactly one request: Start, Save, Delete, Learn next and Retry. → Task 2 (`BusyButton` ignores clicks while busy) and Task 9 (`Start tapped three times calls startToday once`).
3. **Leaving a study run by any route** (✕, the iOS back swipe, a deep link) must bring the tab bar back. → Task 5, test `chrome.studying resets on unmount`.
4. **A search with stray spaces or capitals** ("Bank ", "BANK") must not offer "+ Add" for an existing word, and the prefill must be trimmed. → Task 10, `showAddCard` cases.
5. **Long words and descriptions** (for example "antidisestablishmentarianism", or a description of 300 characters) must wrap inside cards and must not push the page sideways. → Task 2, the theme test asserts `overflow-wrap: anywhere` on `.card`.

---

### Task 1: 15-second request timeout in `apiFetch`

**Files:**
- Modify: `src/app/api.ts` (`ApiDeps`, `apiFetch`)
- Test: `tests/app/api.test.ts`

**Interfaces:**
- Produces: `ApiDeps.timeoutMs?: number` (default `REQUEST_TIMEOUT_MS = 15_000`, exported). After the timeout, `apiFetch` rejects with `ApiError('network')`. A caller's own `init.signal` aborting still rethrows the original error unchanged.

- [ ] **Step 1: Write the failing tests** in `describe('apiFetch')`:

```ts
function hanging(): typeof fetch {
  return ((_p: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_r, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    })) as typeof fetch
}

it('times out a hanging request as a network error', async () => {
  const err = await failure(apiFetch('/api/x', undefined, { fetch: hanging(), timeoutMs: 10 }))
  expect(err).toBeInstanceOf(ApiError)
  expect(err.kind).toBe('network')
})

it('defaults the timeout to 15 s', () => {
  expect(REQUEST_TIMEOUT_MS).toBe(15_000)
})

it('rethrows when the caller aborts', async () => {
  const c = new AbortController()
  const p = apiFetch('/api/x', { signal: c.signal }, { fetch: hanging(), timeoutMs: 1000 })
  c.abort()
  const err = await failure(p)
  expect(err).not.toBeInstanceOf(ApiError)
})

it('does not abort a request that finishes in time', async () => {
  const r = await apiFetch<{ a: number }>('/api/x', undefined, { fetch: async () => json({ a: 1 }), timeoutMs: 50 })
  expect(r).toEqual({ a: 1 })
})
```

- [ ] **Step 2: Run** `npx vitest run tests/app/api.test.ts`. Expected: the new tests FAIL (`timeoutMs` is ignored and the hanging test times out, or `REQUEST_TIMEOUT_MS` is undefined).

- [ ] **Step 3: Implement.**
  - Create an `AbortController`. Abort it from `setTimeout(timeoutMs)`, and also when `init.signal` aborts.
  - Pass its signal to `doFetch` and clear the timer in `finally`.
  - In the catch: if our timer fired, throw `new ApiError('network')`. A `TypeError` is still `network`. Anything else (the caller's abort) is rethrown.
  - Don't use `AbortSignal.any`, which needs iOS 17.4 or later.

- [ ] **Step 4: Run** `npx vitest run tests/app/api.test.ts`. Expected: PASS.

- [ ] **Step 5: Commit** with `feat(app): 15 s request timeout reported as a network error`.

---

### Task 2: Paper theme, base styles, app chrome colours and icon

**Files:**
- Create: `src/app/theme.css`, `public/icons/icon.svg`
- Modify:
  - `src/app/main.ts`: import `./theme.css`;
  - `src/app/App.vue`: delete its global `<style>` block; the rules move into `theme.css`;
  - `index.html`;
  - `public/manifest.webmanifest`;
  - `public/icons/apple-touch-icon.png` (180), `icon-192.png`, `icon-512.png`.
- Test: `tests/app/theme.test.ts`

**Interfaces:**
- Produces the CSS custom properties: `--paper --card --line --ink --ink-soft --muted --accent --accent-ink --track --danger --serif --sans --radius-card --radius-btn`. It also defines stage tokens `--stage-{new|learning|review|known}-{bg|fg|dot}` and result tokens `--result-{correct|almost|wrong}-{bg|border|fg}`.
- Produces these global classes:
  - `.btn-primary`: solid accent, white text, 12px radius;
  - `.btn-ghost`: transparent, 1px `--line` border, `--ink-soft` text;
  - `.btn-danger`: ghost style with `--danger` text;
  - `.card`: `--card` background, 1px `--line` border, 14px radius, `overflow-wrap: anywhere`;
  - `.page`: max-width 640px, 16px padding, bottom padding for the tab bar;
  - `.screen-title`: serif, 28px, 600;
  - `.muted`, `.error`, `.serif`;
  - `.sr-only`: visually hidden text.
- Bare `button` keeps the 44px minimum and inherits `.btn-ghost` looks, so restyled screens only add `.btn-primary` or `.btn-danger` where needed.

- [ ] **Step 1: Write the failing test** `tests/app/theme.test.ts`. Import the files with `?raw`, as `NavBar.test.ts` does.

```ts
import theme from '../../src/app/theme.css?raw'
import indexHtml from '../../index.html?raw'
import manifest from '../../public/manifest.webmanifest?raw'

it('defines the Paper light tokens', () => {
  for (const [k, v] of [['--paper', '#faf6ef'], ['--card', '#ffffff'], ['--line', '#ebe3d6'], ['--ink', '#2b2622'],
    ['--ink-soft', '#5d544b'], ['--muted', '#8a7f72'], ['--accent', '#c4572f'], ['--track', '#efe7da']])
    expect(theme).toMatch(new RegExp(`${k}:\\s*${v}`, 'i'))
})
it('overrides tokens for system dark mode', () => {
  expect(theme).toMatch(/@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{[^}]*--paper:/)
  expect(theme).toContain('color-scheme: light dark')
})
it('wraps long words inside cards', () => {
  expect(/\.card\s*\{([^}]*)\}/.exec(theme)![1]).toContain('overflow-wrap: anywhere')
})
it('sets light and dark theme-color and paper manifest colours', () => {
  expect(indexHtml).toMatch(/name="theme-color" content="#faf6ef" media="\(prefers-color-scheme: light\)"/)
  expect(indexHtml).toMatch(/name="theme-color" content="#[0-9a-f]{6}" media="\(prefers-color-scheme: dark\)"/i)
  expect(JSON.parse(manifest)).toMatchObject({ background_color: '#faf6ef', theme_color: '#faf6ef' })
})
```

- [ ] **Step 2: Run** `npx vitest run tests/app/theme.test.ts`. Expected: FAIL (`theme.css` does not exist).

- [ ] **Step 3: Write `theme.css`.**
  - Use the tokens and classes above, with the values from the spec.
  - For the dark palette, start from the spec's suggested "night paper" values (`--paper #1e1915`, `--card #2a231e`, `--line #3a3029`, `--ink #efe6d8`, `--accent #e07a4f`). Adjust them until text and the stage and result chips pass AA. Check the ratios with any contrast calculator and note them in the commit body.
  - `body` gets `background: var(--paper); color: var(--ink); font-family: var(--sans)`. Keep the safe-area padding rules from `App.vue`.
  - Remove `<style>` from `App.vue` and import the CSS in `main.ts`.

- [ ] **Step 4: Update `index.html` and the manifest.**
  - In `index.html`, replace the single `theme-color` with two `media` variants: light `#faf6ef`, dark = `--paper` dark. Also add `<meta name="color-scheme" content="light dark">` and `<meta name="apple-mobile-web-app-status-bar-style" content="default">`.
  - In the manifest, set `background_color` and `theme_color` to `#faf6ef`.

- [ ] **Step 5: Draw the icon.**
  - Write `public/icons/icon.svg`: a full-bleed `#3a2e26` square (no rounded corners), a cream `#f3e9da` serif `[ ]` with a `#e07a4f` dot centred between the brackets, as in `icon.html` option 3. Outline the glyphs as paths so rendering doesn't depend on fonts.
  - Render it to the three PNGs at 180, 192 and 512 px. Use any tool that doesn't touch `package.json`, for example `npx --yes @resvg/resvg-js-cli@2 --fit-width 512 public/icons/icon.svg public/icons/icon-512.png`.
  - Open each PNG with the Read tool to check it visually.

- [ ] **Step 6: Run** `npm test && npm run typecheck && npm run build`. Expected: PASS, and the build succeeds.

- [ ] **Step 7: Commit** with `feat(app): Paper theme tokens, dark mode, chrome colours and icon`.

---

### Task 3: `BusyButton` and `Skeleton`

**Files:**
- Create: `src/app/components/ui/BusyButton.vue`, `src/app/components/ui/Skeleton.vue`
- Test: `tests/app/ui.test.ts`

**Interfaces:**
- Produces `BusyButton`:
  - props `{ busy?: boolean; busyLabel: string; disabled?: boolean; type?: 'button' | 'submit' }` (default `'button'`);
  - the default slot is the idle label; other attributes (class, `data-*`) fall through;
  - while `busy`, it renders a spinner (`aria-hidden`) plus `busyLabel`, keeps its width, sets `disabled` and `aria-busy="true"`, and swallows clicks;
  - it emits nothing of its own, so native `click` falls through.
- Produces `Skeleton`:
  - props `{ lines?: number }` (default 3);
  - renders `<div role="status" class="skeleton">` with `<span class="sr-only">Loading…</span>` and `lines` pulsing `--track` bars of varying width;
  - the pulse stops under reduced motion.
  - The text "Loading…" keeps the existing tests that look for it working.

- [ ] **Step 1: Write the failing tests:**
  - `BusyButton shows the idle label and is enabled`;
  - `BusyButton shows busyLabel, aria-busy and disabled while busy` (asserts `text()` is `'Saving…'`, `attributes('aria-busy') === 'true'`, the `disabled` attribute is defined);
  - `BusyButton ignores clicks while busy` (mount it with `attrs: { onClick: spy }` and `busy: true`, trigger click three times, expect `spy` not called);
  - `BusyButton passes type=submit through`;
  - `Skeleton has role=status and accessible Loading… text`;
  - `Skeleton stops pulsing under reduced motion` (the raw source contains `prefers-reduced-motion: reduce`).
- [ ] **Step 2: Run** `npx vitest run tests/app/ui.test.ts`. Expected: FAIL (the components don't exist).
- [ ] **Step 3: Implement both components.** Draw the spinner as a 16px CSS ring in `currentColor` that rotates, and stop the rotation under reduced motion. Keep the label visible beside it.
- [ ] **Step 4: Run** `npx vitest run tests/app/ui.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** with `feat(app): busy button and skeleton components`.

---

### Task 4: `PillGroup`, `NumberStepper`, `FlipCard`

**Files:**
- Create: `src/app/components/ui/PillGroup.vue`, `NumberStepper.vue`, `FlipCard.vue` (all in `src/app/components/ui/`)
- Test: `tests/app/ui.test.ts` (extend it)

**Interfaces:**
- `PillGroup<T extends string>`:
  - props `{ modelValue: T; options: Array<{ value: T; label: string }>; ariaLabel: string }`;
  - emits `update:modelValue`;
  - renders `<div role="group" :aria-label>` of `<button type="button" :aria-pressed>`. The selected pill is filled with accent and the others are ghost. It wraps onto several lines.
- `NumberStepper`:
  - props `{ modelValue: string; min: number; max: number; name: string; label: string }`;
  - emits `update:modelValue` with a string;
  - renders a label, `<button aria-label="Decrease {label}">−</button>`, `<input type="number" inputmode="numeric" :name :min :max>` and `<button aria-label="Increase {label}">+</button>`;
  - − and + step the parsed whole number by 1, clamped to `[min, max]`. A blank or invalid value steps to `min`;
  - − is disabled at `≤ min` and + at `≥ max`. Typing still works.
- `FlipCard`:
  - props `{ flipped: boolean }`; slots `front` and `back`;
  - the back slot renders only while `flipped`;
  - the front stays in the DOM, but gets `inert` and `aria-hidden="true"` while flipped;
  - the turn is a 3D `rotateY` of 300 ms. Under reduced motion it is an instant swap, or a fade of 150 ms or less.

- [ ] **Step 1: Write the failing tests:**
  - `PillGroup marks the selected pill pressed and emits on click`;
  - `NumberStepper + and − step and clamp` (from '3', min 1, max 5: + → '4'; from '5', + is disabled; from '1', − is disabled; from 'abc', + → '1');
  - `NumberStepper keeps the input name for forms` (`input[name="dailyLearning"]` exists);
  - `FlipCard renders only the front until flipped`;
  - `FlipCard makes the front inert when flipped and shows the back`;
  - `FlipCard has a reduced-motion override` (raw source contains `prefers-reduced-motion: reduce`).
- [ ] **Step 2: Run** `npx vitest run tests/app/ui.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement the three components.**
- [ ] **Step 4: Run** `npx vitest run tests/app/ui.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** with `feat(app): pill group, number stepper and flip card`.

---

### Task 5: Bottom tab bar, study header and the `chrome` store

**Files:**
- Create: `src/app/chrome.ts`, `src/app/components/TabBar.vue`, `src/app/components/StudyHeader.vue`
- Modify: `src/app/App.vue` (render `<TabBar v-if="!chrome.studying" />` after `<RouterView />`, replacing `NavBar`)
- Delete: `src/app/components/NavBar.vue`, `tests/app/NavBar.test.ts`
- Test: `tests/app/TabBar.test.ts`

**Interfaces:**
- `chrome.ts`:
  - `export const chrome = reactive({ studying: false })`;
  - `export function useStudying(active: Ref<boolean> | (() => boolean)): void`. This watches `active` immediately and sets `chrome.studying`. On `onUnmounted` it sets `chrome.studying = false`.
- `TabBar`:
  - five `RouterLink`s, in order: `/` Today (exact-active), `/words` Words, `/practice` Practice, `/stats` Stats, `/settings` Settings;
  - each link has an inline SVG icon (`aria-hidden`) and a visible label, and is at least 44×44;
  - the active link gets `.active` (accent colour);
  - the bar is `position: fixed; bottom: 0`, with `padding-bottom: env(safe-area-inset-bottom)`, a `--card` background and a `--line` top border;
  - `.page` already reserves room for it (Task 2).
- `StudyHeader`:
  - props `{ index: number; total: number; label: string }`; emits `close`;
  - renders a `<button aria-label="Close">✕</button>`, the text "`{index+1} of {total}`", the `label` in serif accent, and a thin progress bar with `role="progressbar"` and `aria-valuenow=index`, `aria-valuemax=total`.

- [ ] **Step 1: Write the failing tests:**
  - `TabBar renders the five tabs in order with labels` (hrefs `['/', '/words', '/practice', '/stats', '/settings']`; texts `['Today', 'Words', 'Practice', 'Stats', 'Settings']`);
  - `TabBar marks the current tab active`;
  - `TabBar keeps 44px tap targets` (raw-source rule check, like the old NavBar test);
  - `StudyHeader shows "5 of 12" and emits close`;
  - `chrome.studying resets on unmount`: mount a test component that calls `useStudying(() => true)`, expect `chrome.studying === true`, unmount, expect `false`;
  - `App hides the tab bar while studying`: mount `App` with a memory router, set `chrome.studying = true`, and expect no `nav`.
- [ ] **Step 2: Run** `npx vitest run tests/app/TabBar.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the three files and update `App.vue`. Delete `NavBar.vue` and its test.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** with `feat(app): bottom tab bar and study header`.

---

### Task 6: Index card: prompt, card components, feedback and the progress line

**Files:**
- Create: `src/app/progressLine.ts`
- Modify: `src/app/components/cards/CardPrompt.vue`, `ChooseCard.vue`, `WriteCard.vue`, `FlashCard.vue`, `CardFeedback.vue`
- Test: `tests/app/progressLine.test.ts`, `tests/app/cards.test.ts`, `tests/app/CardFeedback.test.ts`

**Interfaces:**
- Consumes `FlipCard` (Task 4), `AnswerResponse` from `src/shared/api.ts`, and `LEVEL_TARGET` from `src/shared/rules/constants.ts`.
- Produces `progressLine(r: Pick<AnswerResponse, 'result' | 'counted' | 'transition' | 'meaning'>): string | null` in `src/app/progressLine.ts`, using the rules exactly as the spec's "Progress line" section gives them. The transition copy is:
  - `level-up`: 'Moved to Level 2'
  - `graduated`: 'Graduated to Review'
  - `back-to-learning`: 'Back to Learning'
  - `step-up`: 'Review step up'
  - `known`: 'Now Known'

  The level line reads `Level ${level} · ${n} more correct to ${level === 1 ? 'level 2' : 'graduate'}`, where `n = LEVEL_TARGET - levelCorrect`. It always says "correct", and with `LEVEL_TARGET = 2` the value of `n` is 1 or 2.
- Produces a new optional prop on `CardFeedback`, `progress?: string | null`, rendered as `<p class="progress-line" data-testid="progress-line">`. The default slot (Next, Retry and so on) is wrapped in `.card-actions`, which is `position: sticky; bottom: 0` with safe-area padding, so Next stays pinned within reach.
- `CardFeedback` becomes the **back face**:
  - the root gets `class="card result-{result}"`, tinted with the `--result-*` tokens;
  - the result line keeps today's exact copy (the tests assert it), followed by the word in large serif and `SpeakButton`, then the `note`, the `progress` line and the slot.
- `CardPrompt`, `ChooseCard` and `WriteCard` keep their props, emits and test hooks (`aria-label="Your answer"`, `data-testid`s):
  - the prompt sits in a `.card` (paper index card) with the part of speech in small caps, the description in serif at 20px, and the examples below a rule in italic serif;
  - choose options become full-width `btn-ghost` buttons;
  - Write puts Hint (ghost) and Check (`btn-primary`) side by side, with Check about twice as wide.
- `FlashCard` uses `FlipCard` internally. The front is the prompt plus a primary "Show word" button. The back is the word, 🔊, and "Knew it" / "Didn't" buttons. The emits stay the same.

- [ ] **Step 1: Write the failing tests** in `tests/app/progressLine.test.ts`. Build `meaning(...)` with `progress({...})` from `fixtures.ts`.
  - transition `graduated` → `'Graduated to Review'`, and the same for each of the other four;
  - learning L1, `levelCorrect: 1`, counted correct → `'Level 1 · 1 more correct to level 2'`;
  - learning L2, `levelCorrect: 0`, wrong (`counted: false`) → `'Level 2 · 2 more correct to graduate'`;
  - learning L1, correct but `counted: false` → `null`;
  - stage `review` or `known` with no transition → `null`.
- [ ] **Step 2: Write the failing component tests:**
  - in `CardFeedback.test.ts`: `renders the progress line when given` and `omits it when null`;
  - in `cards.test.ts`: `FlashCard flips to the word on Show word and still emits done`. Keep every existing card test passing unchanged.
- [ ] **Step 3: Run** `npx vitest run tests/app/progressLine.test.ts tests/app/CardFeedback.test.ts tests/app/cards.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 4: Implement** `progressLine.ts` and restyle the five components as described.
- [ ] **Step 5: Run** `npm test`. Expected: PASS.
- [ ] **Step 6: Commit** with `feat(app): index-card study card, flip, and progress line`.

---

### Task 7: Daily session screen

**Files:**
- Modify: `src/app/views/SessionView.vue`
- Test: `tests/app/SessionView.test.ts`

**Interfaces:**
- Consumes:
  - `useStudying` and `StudyHeader` (Task 5);
  - `FlipCard` (Task 4);
  - `BusyButton` and `Skeleton` (Task 3);
  - `progressLine` and the `CardFeedback` `progress` prop (Task 6).
- Changes to `Feedback`: add `progress: string | null` (set from `progressLine(resp)` when a save is acked, otherwise `null`) and `slow: boolean`.

**What changes:**
- `useStudying(() => phase.value === 'cards')`.
- Replace the `.progress` line with a `<StudyHeader>`:
  - `index`;
  - `total = queue.length`;
  - `label` is 'Flashcard', 'Choose' or 'Write' by `card.step`, with ' · practice' appended for practice cards;
  - `@close` → `router.push('/')`.
- Wrap the card component in `<FlipCard :flipped="!!feedback">`, with the card component as the front and `CardFeedback` as the back. The `another_word` reset already clears `feedback`, so the card flips back to the front on its own. Keep the existing `:key`.
- **Slow-save line.** When `send` sets `pending`, start a 1000 ms timer that sets `f.slow = true` if it is still pending. Clear the timer on ack, error, `resetCard` and unmount.
  - While `slow`, show `<p role="status">Saving your answer…</p>` above Next.
  - Next becomes `<BusyButton class="btn-primary" :busy="feedback.status === 'pending' && feedback.slow" busy-label="Saving…" :disabled="feedback.status !== 'acked'">Next</BusyButton>`.
- The Retry buttons for words, load and the answer save become `BusyButton`s with "Retrying…" while their promise runs.
- `phase === 'loading'` renders `<Skeleton />` instead of the "Loading…" paragraph.
- `SessionSummary` is restyled into a `.card`: the counts, the transitions list, the streak in accent, and Done as `btn-primary`. Its text stays the same.

- [ ] **Step 1: Write the failing tests** (`vi.useFakeTimers()` where needed; restore afterwards):
  - `shows "Saving your answer…" only after 1 s of pending`: hold `postAnswer` with `deferred()`, answer, advance 999 ms → absent, advance 1 ms → present. Next shows 'Saving…' and is disabled. Resolve → the line is gone and Next is enabled.
  - `shows the progress line after the save is acked`: `postAnswer` resolves `answer('correct', { counted: true, meaning: {...m1, progress: progress({ stage: 'learning', level: 1, levelCorrect: 1 })} })` → `[data-testid=progress-line]` text `'Level 1 · 1 more correct to level 2'`.
  - `timeout then Retry reuses the id`: the first `postAnswer` rejects `new ApiError('network')`, Retry → the second call has the same `id`, and Next stays disabled until it resolves.
  - `hides the tab bar while answering and restores it on leave`: `chrome.studying` is true in cards and false after unmount.
  - `Close returns to Today`.
- [ ] **Step 2: Run** `npx vitest run tests/app/SessionView.test.ts`. Expected: the new tests FAIL. Existing tests either pass or fail only because of markup changes. Fix those selectors in Step 4 without weakening what they assert.
- [ ] **Step 3: Implement** the changes listed above.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** with `feat(app): Paper session screen with slow-save feedback`.

---

### Task 8: Practice screen

**Files:**
- Modify: `src/app/views/PracticeView.vue`
- Test: `tests/app/PracticeView.test.ts`

**Interfaces:**
- Consumes `PillGroup`, `FlipCard`, `Skeleton`, `BusyButton` (Tasks 3–4), and `useStudying` and `StudyHeader` (Task 5).

**What changes:**
- Setup screen:
  - a `.screen-title` "Practice";
  - Scope and Mode become `<PillGroup>`s, keeping the `aria-label`s "Scope" and "Mode" and the `aria-pressed` semantics;
  - "Start practice" is `btn-primary`;
  - loading shows `<Skeleton :lines="2" />`, and Retry uses `BusyButton`.
- `useStudying(() => phase.value !== 'setup')`.
- The cards phase uses `<StudyHeader label="Flashcard|Choose|Write" @close="phase = 'setup'">` and the same `FlipCard` wrapping as Task 7. There's no progress line in Practice.
- The end screen puts the tally in a `.card`, with "Practice again" as `btn-primary` and "Done" as `btn-ghost`.

- [ ] **Step 1: Write the failing tests:**
  - `Close during a run returns to setup and shows the tab bar` (`chrome.studying` is false);
  - `the end screen keeps the tab bar hidden`.
- [ ] **Step 2: Run** `npx vitest run tests/app/PracticeView.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the changes.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** with `feat(app): Paper practice screen`.

---

### Task 9: Today screen

**Files:**
- Modify: `src/app/views/TodayView.vue`
- Test: `tests/app/TodayView.test.ts`

**Interfaces:**
- Consumes `BusyButton` and `Skeleton` (Task 3).
- Produces a computed `progress: { done: number; total: number } | null`. It is `null` when `today.items === null`; otherwise `done` = the answered items and `total` = `items.length`.

**What changes:**
- A `.screen-title` "Today" and the local date under it in `--muted` (`toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })`).
- One `.card` holds:
  - a big serif number (the remaining `reviews + learning`, or ✓ when done);
  - the streak in accent when `> 0`;
  - the counts line;
  - the progress bar when `progress` isn't null: `<div role="progressbar" :aria-valuenow="done" aria-valuemin="0" :aria-valuemax="total" :aria-label="`${done} of ${total} done`">`, an accent fill on `--track`;
  - then the action. Start is a `BusyButton` (`:busy="starting"`, busy label "Starting…"). Resume and Done keep their current text.
- Loading → `<Skeleton :lines="3" />`. Retry → `BusyButton` "Retrying…".

- [ ] **Step 1: Write the failing tests:**
  - `shows no progress bar before Start`;
  - `shows the progress bar with "4 of 12 done" while resuming`;
  - `shows a full bar when done`;
  - `Start tapped three times calls startToday once and shows Starting…` (hold `startToday` with a deferred).
- [ ] **Step 2: Run** `npx vitest run tests/app/TodayView.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the changes.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** with `feat(app): Paper Today screen with session progress bar`.

---

### Task 10: Words screen, search-to-add and word cards

**Files:**
- Modify: `src/app/search.ts`, `src/app/format.ts`, `src/app/views/WordsView.vue`, `src/app/components/MeaningSummary.vue`
- Test: `tests/app/search.test.ts`, `tests/app/format.test.ts`, `tests/app/WordsView.test.ts`

**Interfaces:**
- Produces `showAddCard(words: Word[], query: string): boolean` in `search.ts`. It's true when the trimmed query is not empty and no `word.text` equals it, using the same `norm` as `searchWords` (NFC, lowercase).
- Produces `stageTone(p: Progress): 'new' | 'learning' | 'review' | 'known'` and `stageChip(p: Progress, today: LocalDate): string` in `format.ts`. `stageChip` returns `stageBadge(p)`, plus `` ` · ${formatDate(p.dueDate, today)}` `` for review meanings that have a `dueDate`.
- `MeaningSummary` emits the same events. It gains props `busy?: 'delete' | 'learn-next' | null` and drives its Delete and Learn next `BusyButton`s from them.

**What changes:**
- A `.screen-title` "Words", then the search input. The separate "Add word" `RouterLink` is removed.
- Above the list:
  - when `query` is blank and words exist, a dashed accent `.add-card` `RouterLink` to `/words/new` reading "+ New word";
  - when `showAddCard`, the card reads "+ Add “{trimmed query}”", with "Not in your list yet" below, and links to `{ path: '/words/new', query: { text: trimmedQuery } }`.
- "No words yet" keeps the "+ New word" card. With no matches, the add card plus "No matches." show.
- Each word is a `.card`:
  - the existing `data-testid="word-toggle"` button holds the word in serif and, at the top right, "n meanings" (or the first meaning's part of speech when there's only one);
  - below are the first meaning's description, with `[hints]` in `--muted`, and one stage chip per meaning (`stageChip`, coloured by `stageTone`);
  - expanding works as today, with the actions in a row: Edit and Add meaning as ghost buttons, Delete as `btn-danger`.
- Busy state: track `busy = ref<{ kind: 'delete-word' | 'delete' | 'learn-next'; id: number } | null>` around `run(...)`. The matching Delete / Learn next show "Deleting…" / "Adding…". Loading → `<Skeleton />`. Retry → `BusyButton`.

- [ ] **Step 1: Write the failing tests:**
  - in `search.test.ts`, `showAddCard`:
    - `''` → false; `'   '` → false;
    - `'serendipity'` with no such word → true;
    - `'Bank '` and `'BANK'` when "bank" exists → false;
    - `'bank'` when only "riverbank" exists → true;
  - in `format.test.ts`: `stageTone` for all four stages; `stageChip` for review with a due date → `'Review · Oct 21'`;
  - in `WordsView.test.ts`:
    - `typing an unknown word offers + Add that links with the trimmed text` (the href contains `text=serendipity`);
    - `no Add card for an exact match`;
    - `shows Deleting… on the word being deleted` (hold the delete with a deferred; `confirm` is stubbed to true).
- [ ] **Step 2: Run** `npx vitest run tests/app/search.test.ts tests/app/format.test.ts tests/app/WordsView.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the helpers and the screen changes. Update existing tests that clicked the removed "Add word" link to use the add card.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** with `feat(app): Paper word list with search-to-add`.

---

### Task 11: Word edit screen

**Files:**
- Modify: `src/app/views/WordEditView.vue`, `src/app/components/MeaningFields.vue`
- Test: `tests/app/WordEditView.test.ts`

**Interfaces:**
- Consumes `PillGroup`, `BusyButton` and `Skeleton`.
- `MeaningFields` swaps the part-of-speech `<select data-testid="pos">` for `<PillGroup aria-label="Part of speech" data-testid="pos" :options="[{ value: '', label: '—' }, ...parts]">`, bound to `meaning.partOfSpeech`. Its `disabled` prop also disables "Delete this meaning", which becomes a `BusyButton` (`btn-danger`, busy label "Deleting…").

**What changes:**
- New word (not `isEdit`): on setup, if `route.query.text` is a non-empty string, set `form.text` to it trimmed.
- The title is a `.screen-title`, and each meaning fieldset is a `.card`. Field hints use `<small class="muted">`.
- Save is a `BusyButton` (`btn-primary`, `type="submit"`, `:busy="saving"`, busy label "Saving…"). Cancel is `btn-ghost`. "Add as new meaning(s)…" is a `BusyButton` with "Saving…".
- Loading → `<Skeleton />`. Retry → `BusyButton`.

- [ ] **Step 1: Write the failing tests:**
  - `prefills the word from ?text=` (`/words/new?text=serendipity` → the word input value is `'serendipity'`);
  - `ignores ?text= when editing`;
  - `picks a part of speech with pills` (click the 'verb' pill → the saved payload has `partOfSpeech: 'verb'`);
  - `Save shows Saving… and ignores repeat taps` (one `createWord` call).
  
  Update the existing tests that used the `pos` select so they click pills instead, keeping their assertions on the payload.
- [ ] **Step 2: Run** `npx vitest run tests/app/WordEditView.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the changes.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** with `feat(app): Paper word editor with pills and prefill`.

---

### Task 12: Stats and Settings screens

**Files:**
- Modify: `src/app/views/StatsView.vue`, `src/app/views/SettingsView.vue`
- Test: `tests/app/StatsView.test.ts`, `tests/app/SettingsView.test.ts`

**Interfaces:**
- Consumes `NumberStepper`, `BusyButton` and `Skeleton`, and `stageTone` (Task 10) for the tile dots.

**What changes:**
- Stats:
  - a `.screen-title` "Statistics" and the streak in accent;
  - the tiles become `.card`s with a serif number and a stage dot (the `data-testid="tile"` stays);
  - the totals line, then "Most missed" as a list of `.card` links (the same `RouterLink` targets);
  - loading → `<Skeleton />`; the streak Retry and words Retry are `BusyButton`s.
- Settings:
  - sections become `.card`s with serif `h2`;
  - the two number inputs become `<NumberStepper name="dailyLearning" label="Learning cards per day" :min="1" :max="50">` and `<NumberStepper name="queueSize" label="Learning queue size" :min="1" :max="100">`. Both still clear `saved` on change, and the validation messages stay the same;
  - Save is a `BusyButton` (`btn-primary`, submit, `:busy="saving"`, "Saving…");
  - Test voice is `btn-ghost`; loading → `<Skeleton :lines="2" />`.

- [ ] **Step 1: Write the failing tests** in `SettingsView.test.ts`:
  - `+ raises Learning cards per day and Save sends it`;
  - `− is disabled at 1 and + at 50`;
  - `Save shows Saving… while the request runs`.
  
  Existing tests that use `setValue` on `input[name=…]` keep working.
- [ ] **Step 2: Run** `npx vitest run tests/app/SettingsView.test.ts tests/app/StatsView.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** both screens.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** with `feat(app): Paper stats and settings with steppers`.

---

### Task 13: Final pass — consistency, dark mode, build, preview

**Files:**
- Modify: whatever the sweep finds.
- Docs: add a short "M5 notes" section to the end of this plan with anything deferred.

- [ ] **Step 1: Sweep for hard-coded colours.** Run `grep -rnE "#[0-9a-fA-F]{3,6}\b" src/app --include=*.vue`. Expected: no matches, except inside SVG icon markup. Replace any with tokens.
- [ ] **Step 2: Check the remaining "Loading…" paragraphs.** Run `grep -rn "Loading…" src/app`. Expected: only `Skeleton.vue`.
- [ ] **Step 3: Run** `npm test && npm run typecheck && npm run build`. Expected: everything passes and the build succeeds.
- [ ] **Step 4: Look at it in a local preview.**
  - Run `npm run build && npx vite preview`. If a browser tool is available, view each screen at 390×844 in light and in emulated dark mode.
  - Check that nothing scrolls sideways, the tab bar clears the content, the flip works and is skipped under emulated reduced motion, and a 300-character description wraps.
  - If no browser tool is available, say so in the hand-off instead of claiming you checked it.
- [ ] **Step 5: Commit** with `chore(app): M5 consistency pass`.
- [ ] **Step 6: Hand off to the owner** with a short iPhone checklist:
  - light and dark, by switching the iPhone appearance;
  - the new Home Screen icon (needs a fresh Add to Home Screen);
  - a slow answer save, using Settings › Developer › Network Link Conditioner, or Low Data Mode on a weak signal;
  - the flip with Reduce Motion on and off.

---

## M5 notes

Deferred or worth knowing after the final pass (Task 13):

- **Flashcard back:** "Knew it" / "Didn't" sit inside the flipped card, right under the word, not pinned to the bottom of the screen like Next. They are within thumb reach on a short card. Pin them the same way as Next if the owner wants that.
- **Words search clear button:** the native `type="search"` clear (×) control uses the browser's own colour (blue in Chrome). iOS Safari draws its own grey one. It is not themed.
- **Stats title:** the screen title reads "Statistics" while the tab says "Stats". It was left as it was.
- **Error state on a study card:** a failed save shows the error, Retry, and a disabled Next under it (unchanged behaviour from Task 7).
- **Checked only in desktop Chrome:** the preview check used headless Chrome at 390×844. It could not exercise iOS safe-area insets (`env()` is 0 there), so the inset arithmetic still needs the on-device check.
