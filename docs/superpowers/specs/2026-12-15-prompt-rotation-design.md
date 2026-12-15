# GLOSS-007 — Rotate prompts across study sessions

Approved by owner · 2026-12-15

## Intent and goals

Independent draws can show the same cue on consecutive study days. Give each meaning a different prompt type whenever possible, even across devices or a switch from Choose to Write. Keep enough history to compare accuracy by prompt type later.

## Approaches

1. **Skip the previous type on daily cards (selected).** Two eligible types alternate. With three, either of the other two can appear. The existing daily answer log supplies the history.
2. **Cycle through all eligible types.** Guarantees coverage before repeating, but requires more history and a policy for mid-cycle edits. With a fixed order, the next prompt is predictable.
3. **Include free practice in rotation.** Covers more encounters, but needs separate persistent practice history and lets practice influence the next daily card.

## Decisions

- Use approach 1. For each daily Choose or Write card, compute the currently safe variants using the existing rules. Exclude the previous type when any other type is eligible. Sample uniformly by remaining type, then uniformly among safe examples if needed. With unknown or ineligible history, use the existing draw. A description alone always works.
- Read the latest earlier daily answer by session date for that meaning, regardless of mode, result, hint use or progression credit. Return its nullable prompt type on the stored plan item when starting or resuming. Use an indexed lookup within the plan query. A card abandoned before submission leaves no history.
- Pick once per mounted card. Send the displayed type with the daily answer, preserving it across submission retries. When variation is off, show and record description. A retry for “Another word” stays on the same prompt.
- Add nullable answers.prompt_kind in D1. Accept an optional promptKind on POST /api/answers limited to description, example or translation. Missing values and historical rows mean unknown. Store it in the existing atomic answer write. Replaying an answer cannot overwrite the original. This field reports what the client displayed and has no role in grading.
- Keep flashcards, end-of-session repeats and free practice unchanged. They write no history. A repeat still gets an independent draw.

## Non-goals

No accuracy dashboard, exact sentence or text snapshots, extra settings, changes to scheduling, grading, hint availability, feedback or card order.

## Verification and implementation latitude

Test eligibility changes, two- and three-type draws, fallback and disabled variation. Cover both card modes, submission retries, legacy requests, invalid kinds, replay and later-day resume against local D1. Update PRODUCT_SPEC §4 and ARCHITECTURE_SPEC §§4–7 during implementation. Leave helper signatures and index choice to the builder after checking existing indexes.
