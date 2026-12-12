# Varied prompts and shuffled sessions: design

Date: 2026-12-12 · Status: draft for owner review

## Intent

The owner gives correct answers without recalling the word, for two reasons:

1. **The description's opening gives it away.** Every Choose and Write card for a meaning shows the same description, so the owner links the word to the first few words of that description rather than to its meaning.
2. **The order gives it away.** `buildDailyPlan` orders cards in a fixed way: reviews by due date then id, and learning cards by last-asked date then the date they entered Learning. Meanings that move through Learning together tie on those dates, so they come in the same order every day, and the owner recalls a card's position instead of the word.

The fix in both cases is to vary what the owner sees. Each counted card shows one of the cues the meaning already has, and the daily order is shuffled. Each change has its own on/off switch in Settings.

## Goals

1. Choose and Write cards show one prompt, picked at random from the ones the meaning has: the description, one blanked example, or the translation hint(s) only.
2. Each daily session is shuffled, with reviews and learning cards mixed together.
3. Two settings, **Vary the prompt** and **Shuffle the daily session**, each turn its change on or off. With both off, Gloss behaves exactly as it does now.

## Non-goals

- No new data on meanings: no alternative descriptions and no new fields (option C from the discussion, kept for later).
- No "show the description" button on a card that shows an example or the translation. The owner deferred this, so the prompt is all the card shows until the answer.
- No change to which meanings go into a session, to progression, or to the spaced-repetition steps.
- No change to Flashcards.

## Approaches

For prompts, three options were discussed with the owner:

- **A. Pick a prompt at random from the existing data** (picked). Works with what the owner already enters. Meanings with no examples and no translation hint keep showing the description.
- B. Pick the prompt by stage (description while Learning, example first in Review). Rejected for now: too few meanings have examples for it to matter.
- C. Alternative descriptions per meaning. Left for later.

For order, the owner picked: shuffle the whole day, with reviews and learning cards mixed, behind a setting.

## Decisions

### Prompt variants (pure rule)

A new rule in `src/shared/rules/` picks a meaning's prompt from the variants it can use, given the meaning, its accepted forms and an injected `rng`:

| Variant | Available when | The card shows |
|---|---|---|
| `description` | always | the description, as now |
| `example` | at least one example **actually contains a blank** after `blankExamples` | that one blanked example, picked at random from those that qualify |
| `translation` | the description has at least one `[hint]` | only the hint text(s), e.g. `неохочий` |

- It picks uniformly among the available variants. A meaning with only a description always gets `description`.
- An example that `blankExamples` leaves unchanged (the word appears in a form the blanking doesn't match) is never used as a prompt, because it would show the answer.
- The part-of-speech label shows with every variant.

### Counting (owner's choices)

- A correct answer to any variant counts as it does now. A translation-only card counts: the translation is the cue, not extra help.
- Hints in Write stay as they are, except that on a `translation` card the translation hint (hint 3) is left out, since it is already on screen. The card offers 2 hints.
- On an `example` card the translation hint still counts as a hint, as now.

### Where the variant applies

- **Choose and Write cards**, in the daily session and in free practice, when **Vary the prompt** is on.
- **Flashcards always show the full card** (description with hints, plus all examples). They introduce a meaning and never count. *(My call: the first sight of a meaning should be complete.)*
- The variant is picked once when the card appears. A wrong answer asked again at the end of the session gets a new pick. *(My call.)*
- The feedback after an answer is unchanged. *(My call: the description doesn't appear after an answer today either, so showing it would be a separate change.)*

### Shuffle (pure rule)

- `buildDailyPlan` takes an injected `rng`. The service passes `Math.random`, and tests pass a seeded generator. A seed is not needed for stability, because `start()` stores the day's plan and a stored plan is never rebuilt.
- With **Shuffle** on, the plan picks the same meanings as now, shuffles the combined list of reviews and learning cards (Fisher–Yates), then runs `spreadSameWord` as before. With it off, the order is exactly today's.
- Wrong answers are still asked again at the end of the session. A plan already stored for today is not affected by changing the setting. The Settings page already says "Changes apply from the next session."

### Settings storage

- Both switches live in the D1 `settings` row, because the plan is built on the server. The prompt switch sits next to it so Settings has one place for session behaviour, unlike the per-device voice. *(My call.)*
- Migration `0004_settings_variety.sql` adds `shuffle_session INTEGER NOT NULL DEFAULT 1` and `vary_prompt INTEGER NOT NULL DEFAULT 1`. It only adds columns, so it stays backward-compatible for one deploy.
- **Both default to on.** *(My call: the owner asked for the features and the switch is there to turn them off.)*
- `Settings` gains `shuffleSession: boolean` and `varyPrompt: boolean`. `PUT /api/settings` requires both. *(My call: the SPA and the Worker ship in one deploy.)*
- The Settings page gets two checkboxes in the "Daily session" card, saved by the existing Save button.

## Specs to update

- PRODUCT_SPEC §4: prompt variants and how they count.
- PRODUCT_SPEC §6: order when shuffled.
- PRODUCT_SPEC §10: the two settings.
- ARCHITECTURE_SPEC: the `settings` table, `PUT /api/settings`, the `buildDailyPlan` signature and the new rule.

## Left to the builder

- The rule's name and exact return shape.
- How `CardPrompt` gets the variant: a prop from the card, or picked inside it.
- Markup and styling of the translation-only prompt and of the checkboxes.
- The seeded generator used in tests.
