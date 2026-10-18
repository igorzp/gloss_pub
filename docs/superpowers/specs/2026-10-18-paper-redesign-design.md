# Paper redesign and tap feedback: design

Date: 2026-10-18 · Status: draft for owner review

## Why

Gloss v1 works (M0–M4 shipped), but it still looks like an unstyled prototype: system grey buttons, a text nav row at the top, plain "Loading…" lines. The owner uses it daily on an iPhone (home-screen PWA) and wants it to feel calm and pleasant before relying on it.

Real use also showed a usability problem. On a weak connection the owner tapped **Next** in a daily session and nothing happened. They tapped several more times, and after a long pause a "check your connection" message appeared. The cause: Next stays disabled until the answer is saved on the server (`SessionView.vue`, `:disabled="feedback.status !== 'acked'"`), nothing on screen says it is waiting, and `apiFetch` has no timeout of its own, so the error only shows when iOS gives up (up to about a minute).

## Goals

1. A consistent visual style, "Paper", across every screen, in light and dark.
2. Every tap that waits on the server shows clearly that it registered and is in progress.
3. A slow or dead connection turns into a clear error with Retry within 15 seconds.
4. Navigation and the study card are easier to use one-handed.

## Non-goals

- No changes to learning rules, scheduling, the API or the database.
- No new features beyond those listed here. Today gains only a progress bar (owner's choice), not the word-count tiles shown in the mockup.
- No offline mode, service worker or answer queueing.
- No web fonts, CSS framework or UI library. Plain CSS in the existing Vue SFCs, plus one global stylesheet.

## Anti-goals (would count as failure even if it "works")

- A tap that gives no visible response.
- Showing a result or the word before the user has answered, or letting the user move past an answer that has not been saved (the save-before-Next rule stays).
- Animations that ignore iOS Reduce Motion.
- Text or controls that are hard to read or hit: contrast below WCAG AA, or tap targets below 44×44 px.
- Breaking existing tests without replacing what they checked.

## Constraints

- Vue 3 + vue-router SPA served by a Cloudflare Worker; Vite build. iPhone Safari standalone PWA is the main target. Desktop Safari/Chrome should look fine but get no special work.
- Agents push only to `development`. The owner merges to `main`, and Workers Builds deploys from `main`.
- Existing tests in `tests/app` use `@vue/test-utils` + jsdom. Keep them passing and update selectors where markup changes.

## Visual system: "Paper" (owner's choices)

The mockups are in `.superpowers/brainstorm/279-1792305013/content/` (gitignored, on the owner's machine). Use `directions.html` option A, `study-card.html` option 1 and `icon.html` option 3. The values below are the source of truth.

**Light theme**

| Token | Value | Use |
|---|---|---|
| paper | `#faf6ef` | page background |
| card | `#ffffff` | cards, inputs, tab bar |
| line | `#ebe3d6` | card borders, dividers |
| ink | `#2b2622` | main text |
| ink-soft | `#5d544b` | secondary text, examples |
| muted | `#8a7f72` | captions, meta |
| accent | `#c4572f` | primary buttons, active tab, focus, progress |
| track | `#efe7da` | progress-bar track |

**Stage colours** (chip background / text): New `#eceae6` / `#6b7178` (dot `#9aa4ad`); Learning `#fbefd9` / `#9a6a12` (dot `#d79a2b`); Review `#e6edf3` / `#46647d`; Known `#e7f0e9` / `#3f7350` (dot `#5a8f6a`).

**Result tints** for the flipped card: correct green (`#eef5ef` background, `#cfe2d3` border, `#3f7350` text), almost amber (the Learning colours), wrong a muted red of the builder's choosing in the same quiet style.

**Type:** the system sans (`-apple-system, …`) for UI text. A serif `ui-serif, 'New York', Georgia, serif` for words, descriptions, examples, screen titles and big numbers. 16px minimum for inputs (stops iOS zoom).

**Shape:** cards have a 12–16px radius, a 1px `line` border and at most a soft shadow. Primary buttons are solid accent with white text and a 12px radius. Secondary buttons are "ghost": transparent, 1px border, ink-soft text. Destructive buttons are ghost with red text.

**Dark theme ("night paper")** follows the iPhone setting through `prefers-color-scheme: dark`, with no in-app toggle (owner confirmed). The palette is dark warm brown, for example paper `#1e1915`, card `#2a231e`, line `#3a3029`, ink `#efe6d8`, accent lightened to about `#e07a4f`. The exact values are the builder's call, but they must pass AA contrast and keep the stage and result colours distinguishable. Put every colour in CSS custom properties on `:root` and override them for dark mode, so components never hard-code colours.

**Chrome:** `theme-color` meta tags for light and dark (with `media`), manifest `background_color`/`theme_color` set to paper, and `color-scheme: light dark`.

**Icon: "Dictionary bracket".** A cream `[•]` in serif on dark brown `#3a2e26`, with a terracotta dot `#e07a4f`. Replace `public/icons/apple-touch-icon.png` (180), `icon-192.png` and `icon-512.png` with full-bleed square PNGs (iOS rounds the corners). Also keep an SVG source in the repo. How the PNGs are rendered is the builder's call, but don't add runtime dependencies.

## Navigation

- **Bottom tab bar** (owner approved) replaces the top `NavBar` with five tabs: Today, Words, Practice, Stats, Settings. Each tab has an icon and a label, and the active tab is in accent. It is fixed to the bottom, respects `env(safe-area-inset-bottom)`, and page content gets matching bottom padding. Use simple inline SVG icons, not emoji.
- While studying (the `/session` route, and Practice while a run is in progress or on its end screen), the tab bar is hidden. A top bar shows ✕, "5 of 12", and the mode name, with a thin accent progress bar under it. *My call:* ✕ on a session returns to Today, where the session can be resumed. ✕ in Practice returns to the Practice setup screen. Practice saves nothing, so no confirmation is needed.
- Screen titles ("Today", "Words", …) are large serif headings at the top left.

## Screens

**Today.** The current content (streak, counts, Start / Resume (n left) / Done for today) is restyled into one white card in the Paper mockup layout: a big serif number, the streak in accent, and the primary button inside the card. It gains a **progress bar** for today's session (owner's choice): answered items out of all items in `TodayResponse.items`, filling with accent on the track colour, with an accessible label such as "4 of 12 done". It shows only once today's plan exists (`items !== null`), so it's partly filled while resuming and full when done. It's hidden before Start. The New/Learning/Known tiles from the mockup are **not** added (owner's choice).

**Study card ("Index card", owner's choice)** applies to Flash, Choose and Write in both the session and Practice.
- Before answering: a white paper card shows the part of speech as small caps, the description in large serif with the `translation` hint chips, and the examples below a thin rule in italic serif. The answer controls sit under the card: choice options as full-width ghost buttons, or the Write input with a ghost Hint and a primary Check. Revealed hints keep their current behaviour.
- After answering: the card **flips** over (a 3D Y-axis turn of about 300ms) to show the result line (✓ Correct / ≈ Almost / ✗ Wrong, using the current wording), the word in large serif, 🔊, and the existing note or hint text. The card is tinted by the result. **Next** is pinned to the bottom of the screen, above the safe area. With Reduce Motion on, the card switches instantly or crossfades.
- **When it flips** (*my call, matches today's behaviour*): the card flips as soon as the phone checks the answer, just as `CardFeedback` appears today while the save is still `pending`. If the server returns a different result, the tint and result line update in place. If it returns 409 `another_word`, the card goes back to the unanswered front, as today's remount does. Next and "Saving your answer…" sit on the flipped side.
- Progress line (owner approved). This appears only in daily sessions, only after the answer is saved, and is based on the saved progress from `AnswerResponse`:
  - If the answer caused a transition, show it in words, using the wording that exists in `SessionSummary` ("Moved to Level 2", "Graduated to Review", "Back to Learning", "Review step up", "Now Known"). *My call:* the line is the natural place to say this, and it reuses existing wording and data.
  - Otherwise, if the meaning is in Learning and the answer was wrong or counted toward the level, show "Level 1 · 1 more correct to level 2" or "Level 2 · 2 more correct to graduate". This is computed from `level`, `levelCorrect` and `LEVEL_TARGET`, with correct singular and plural.
  - Otherwise show nothing. This covers a correct answer that didn't count (hint used, almost, or already counted today), where a "1 more" line would mislead (*my call*). It also covers meanings outside Learning, and all of Practice.
- Flashcard: "Show word" flips the card. The back shows the word and 🔊 with "Knew it" / "Didn't" as two buttons at the bottom.
- The "another word" message and the error/stale states keep their logic and get restyled.

**Words.**
- Search sits at the top, and there is no separate "Add word" button. When the search box is empty, the first row of the list is a dashed accent card, "+ New word". When the typed text doesn't exactly match a word's text (case-insensitive, trimmed), a dashed accent card "+ Add '<query>'" ("Not in your list yet") appears above any results. Tapping it opens `/words/new?text=<query>` with the word field prefilled (`WordEditView` reads the new `text` query parameter). *My call:* the card also shows when only partial matches exist, so you can still add "bank" when "riverbank" is listed.
- The word list uses white cards: the word in serif, the first meaning's description with `[hints]` muted, "n meanings" (or the part of speech) at top right, and stage chips for each meaning (for example "Learning L2", "Review · Oct 21"). Tapping a card expands it in place to show the existing details and actions, restyled. Expansion and `?open=` behaviour stay as they are.

**Word edit / new.** The same fields restyled. Part of speech becomes **pill buttons** (owner approved): "—" plus each part of speech, one selected. Field hints sit in muted small text. Save is primary, Cancel is ghost, and Delete is red ghost.

**Practice setup.** Scope and Mode become **pill selectors** (owner approved) styled from the existing segmented groups, keeping the same `aria-pressed` semantics. Start practice is primary. The end screen shows the tally in a card, Practice again (primary) and Done (ghost).

**Stats.** The tiles become white cards with a serif number and a stage dot. The streak is shown in accent. Most missed is a list of cards linking to the word, as today.

**Settings.** "Learning cards per day" and "Learning queue size" get **− / + steppers** (owner approved) around a number field you can still type into. The existing limits (1–50, 1–100) and validation messages stay. The stepper buttons disable at the limits. The voice picker becomes a styled select with Test voice as a ghost button. Save is primary.

**Session summary.** A card with the counts, transitions as a short list, the streak, and Done.

## Tap feedback and slow connections (owner's request)

1. **Busy buttons.** Every button that starts a server request shows its own busy state while the request runs: a small spinner, a short label, the same size and position, and it ignores further taps (`aria-busy="true"` plus disabled). The labels are:
   - Today Start: "Starting…"
   - Words and Edit Save: "Saving…"
   - Delete (word or meaning): "Deleting…"
   - Learn next: "Adding…"
   - Settings Save: "Saving…"
   - Retry buttons: "Retrying…"

   Build this as one shared button component or a `busy` prop/class so every place looks the same.
2. **Next while an answer is saving.** Next stays disabled until the save is acknowledged, as now. If the save takes more than about 1s, Next shows a spinner and the line "Saving your answer…" appears just above it. On success the line disappears and Next enables. On failure the existing error and Retry show.
3. **15-second timeout** (owner approved). `apiFetch` aborts any request that hasn't finished in 15s (`AbortSignal.timeout(15000)`, combined with any caller signal) and reports it as `ApiError('network')`, so every existing "check your connection" plus Retry path handles it. Note that a timeout throws a `DOMException` (`TimeoutError`/`AbortError`), not a `TypeError`, so the catch must map it. This is the only behaviour change in the project.
4. **Loading placeholders.** Replace the plain "Loading…" lines on Today, Words, Practice setup, Stats, Settings and the session start with calm paper skeleton blocks shaped like the content, with a gentle pulse that stops under Reduce Motion. They need accessible text ("Loading") for screen readers and tests.

## Left to the builder

- File and component structure: for example a global `theme.css` imported in `main.ts`, plus `TabBar.vue`, `BusyButton.vue` and `Skeleton.vue`.
- Exact spacing, the icon set, the spinner design, and the wrong-result and dark-mode colours, within the constraints above.
- How to render the icon PNGs.
- Test updates. Add tests for the timeout mapping in `api.test.ts`, busy states, the "+ Add '…'" card and prefill, the graduation-line text, steppers at their limits, and the tab bar hiding during study.
