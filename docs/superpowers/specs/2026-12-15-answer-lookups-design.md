# GLOSS-001 — Smaller vocabulary reads when saving answers

Owner approved approach 1 · 2026-12-15

## Intent and goals

Next waits for the Worker to save an answer. Today, even a correct Choose
answer causes `SessionService.answer` to load and map every word and meaning.
With 5,000 words and one meaning each, those two queries alone return 10,000
rows. Keep the common paths proportional to a single word and preserve the
grading and logging rules in PRODUCT_SPEC §4 and ARCHITECTURE_SPEC §4.

## Approaches

1. **Targeted reads with a fallback** (my recommendation). Use existing
   primary keys and the meanings index. Non-exact Write answers still scan
   the vocabulary and pay for one additional target lookup.
2. **Index normalized forms.** Also avoid scans on misses, at the cost of a
   migration, backfill and maintaining the index across imports, edits and
   deletes. A change to one meaning's verb status can affect matching for
   the whole word. Revisit if measurements show the fallback is too costly.

## Decisions for approach 1

- Choose uses the existing ID comparison. Fetch just the selected spelling
  by ID in the word repository for the answer log. Preserve the empty string
  fallback for an unknown selection.
- Write loads the target word with all its meanings. Run the existing shared
  `checkWritten` with that one word. Only a correct result is conclusive.
  This preserves accepted forms from sibling meanings and uses the target
  meaning's part of speech for verb normalization.
- Otherwise run the original check against the full ordered list. For example,
  when the target is “plane” and “plant” is saved, typing “plant” must return
  Another word before Almost. No answer or progress is recorded for that retry.
- Keep validation and replay ahead of grading. Leave the atomic save, date
  rules, API, client, planning and bootstrap unchanged. No cache or migration.

## Verification and builder discretion

Use local migrated D1 with 5,000 synthetic words and one meaning each.
Compare baseline and revised vocabulary rows read and median elapsed time
for Choose, exact Write and a miss using identical inputs and repeated warm
runs. Report the fallback overhead separately. Local elapsed time cannot
establish production Worker CPU usage.

Test the absence of full reads on both common paths, accepted forms, verb
normalization, another-word precedence, raw logged spelling and retries.
Leave repository method names and benchmark instrumentation to the builder.
