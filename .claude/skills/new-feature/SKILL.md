---
name: new-feature
description: Use when the owner asks for a new feature, a behaviour change or a redesign in Gloss — anything bigger than a one-line fix. Runs design → approval → plan → "proceed" → task-by-task execution → verify → review.
---

# New feature

Gloss v1 followed the core of this loop: spec, a plan per milestone (M0–M5), then task-by-task execution with review. M5 also had its own design doc. The `/verify` skill and the `gloss-reviewer` agent were added after v1. Follow this loop for any change bigger than a one-line fix.

## 1. Understand before designing

- Read the relevant parts of PRODUCT_SPEC.md, ARCHITECTURE_SPEC.md and the code the change touches.
- Ask the owner about intent, one question at a time, only when the answer changes what gets built. Never ask what the specs or code already answer.
- Offer 2–3 approaches with trade-offs and a recommendation. The owner picks.

## 2. Design doc

Write `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md`: intent, goals, non-goals, approaches (with the one picked), decisions, and what is left to the builder. Mark your own calls as yours. Get the owner's approval, then commit it.

## 3. Plan

Write `docs/superpowers/plans/YYYY-MM-DD-<topic>.md`:

- A header with the goal, the spec path, global constraints, and a review focus (the inputs most likely to break that no test covers).
- Tasks sized so that each one has its own test cycle and commit. For each task: the files to create or modify, the interfaces it produces or consumes, the failing test first (name and assertions), the exact command with its expected output, and the commit message.

Commit the plan. **Stop and wait for the owner's "proceed".**

## 4. Execute

- Task by task, test first: watch the test fail, make it pass, run the whole suite, commit.
- When the plan is wrong, make the smallest change that satisfies the spec and note the decision so it reaches the owner.
- For larger plans, use a fresh subagent per task and a review per task.

## 5. Finish

- Run `/verify`, then dispatch the `gloss-reviewer` agent on the branch range.
- Fix Critical and Important findings test first, and list the deferred minor ones for the owner.
- Report the decisions you made. Push to `development` only when asked, never to `main`.
