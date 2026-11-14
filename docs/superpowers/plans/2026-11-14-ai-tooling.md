# AI Tooling Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add AGENTS.md (with a CLAUDE.md symlink), project skills, a reviewer agent, permission guardrails and a "How this was built" README section.

**Architecture:** Docs and config only. `AGENTS.md` is the source of agent instructions. Everything under `.claude/` refers to it instead of repeating the rules.

**Tech Stack:** Markdown, Claude Code project config (`.claude/settings.json`, `.claude/skills/*/SKILL.md`, `.claude/agents/*.md`).

**Spec:** docs/superpowers/specs/2026-11-14-ai-tooling-design.md

## Global Constraints

- No product code changes. `npm test` and `npm run typecheck` stay green.
- `CLAUDE.md` is a relative symlink to `AGENTS.md` (git mode `120000`).
- AGENTS.md stays under about 80 lines and links PRODUCT_SPEC / ARCHITECTURE_SPEC rather than copying them.
- Nothing claims the agent config existed during v1.
- Skills don't depend on the superpowers plugin.
- Work on `development`. Commit per task, and don't push.

## Review Focus

1. A deny rule that doesn't match real invocations (`npx wrangler d1 migrations apply gloss-prod --remote`, `npx wrangler deploy`, `git push origin main`). Check each pattern against the Claude Code permission syntax docs.
2. An allow rule broad enough to let a remote command through, for example a `Bash(npx wrangler:*)` allow. Allow only `--local` migration commands.
3. A symlink committed as a plain file, for example on a copy or with `core.symlinks=false`. Check `git ls-files -s CLAUDE.md`.
4. Skill or agent frontmatter missing `name`/`description`, so Claude Code won't load it.
5. AGENTS.md facts that don't match the repo (commands, paths, test projects).

---

### Task 1: AGENTS.md, CLAUDE.md symlink and guardrails

**Files:**
- Create: `AGENTS.md`
- Create: `CLAUDE.md` → symlink to `AGENTS.md`
- Create: `.claude/settings.json`

- [ ] **Step 1: Write `AGENTS.md`** with the sections from spec §"What gets added" item 1: stack summary with spec links, commands, layering rule (ARCHITECTURE_SPEC §7.1), test layout (vitest projects `unit` and `worker` from `vitest.config.ts`), migration compatibility (§12), hard limits, plan-first workflow, commit style.
- [ ] **Step 2: Create the symlink:** `ln -s AGENTS.md CLAUDE.md`
- [ ] **Step 3: Verify:** `readlink CLAUDE.md` prints `AGENTS.md`. After `git add`, `git ls-files -s CLAUDE.md` starts with `120000`.
- [ ] **Step 4: Write `.claude/settings.json`** with `permissions.allow` (`npm test`, `npm run typecheck`, `npm run build`, local D1 migrations apply, read-only git: status/diff/log) and `permissions.deny` (any wrangler command with `--remote`, `wrangler deploy`, `wrangler d1 create`, `git push` to `main`, all for both `npx wrangler` and `wrangler`).
- [ ] **Step 5: Verify:** `node -e "JSON.parse(require('fs').readFileSync('.claude/settings.json','utf8'))"` exits 0. Check every pattern against the Claude Code settings docs.
- [ ] **Step 6: Commit:** `git add AGENTS.md CLAUDE.md .claude/settings.json && git commit -m "docs: AGENTS.md with CLAUDE.md symlink and agent guardrails"`

### Task 2: Skills and reviewer agent

**Files:**
- Create: `.claude/skills/new-feature/SKILL.md`
- Create: `.claude/skills/add-migration/SKILL.md`
- Create: `.claude/skills/verify/SKILL.md`
- Create: `.claude/agents/gloss-reviewer.md`

- [ ] **Step 1: `new-feature`:** frontmatter `name: new-feature` and a `description` that triggers on new features or changes. Body: write a design in `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md`, get approval, write a plan in `docs/superpowers/plans/YYYY-MM-DD-<topic>.md` (tasks with files, tests and commit), stop for the owner's "proceed", execute task by task with a fresh subagent and review per task, finish with `verify` and `gloss-reviewer`.
- [ ] **Step 2: `add-migration`:** next number after the highest in `migrations/` (currently `0003`), `NNNN_snake_name.sql`; add-only changes; the typed method in the matching `src/worker/repositories/*` file (SQL only there, snake_case rows → camelCase domain types, an immediate form plus a prepared-statement form for `batch()` when a service combines writes); a test in `tests/worker/` (migrations load through `TEST_MIGRATIONS`); `npx wrangler d1 migrations apply gloss-prod --local` for the dev DB. Never `--remote`.
- [ ] **Step 3: `verify`:** run `npm test`, `npm run typecheck`, `npm run build`; report pass/fail with the real output; for UI changes, point to `npm run build && npx vite preview`. Never claim success without the output.
- [ ] **Step 4: `gloss-reviewer`:** frontmatter `name`, `description`, `tools: Read, Grep, Glob, Bash`. Body: review `git diff` (or the given range) against AGENTS.md; checklist: SQL outside repositories, business rules in routes, impure code in `src/shared/rules`, missing tests, non-additive migrations, remote/prod actions, push to `main`; output findings by severity with `file:line`. Read-only: never edits.
- [ ] **Step 5: Verify:** every file starts with `---` frontmatter containing `name:` and `description:` (`head -5` on each).
- [ ] **Step 6: Commit:** `git add .claude/skills .claude/agents && git commit -m "docs: project skills and reviewer agent"`

### Task 3: README "How this was built"

**Files:**
- Modify: `README.md` (new section after the intro, before "Local development")

- [ ] **Step 1: Write the section:** built with Claude Code agents. Owner wrote the product intent and made the decisions; agents wrote the specs, the per-milestone plans (M0–M5) and all the code, executed plan by plan with a review per task; every commit co-authored. Links: PRODUCT_SPEC, ARCHITECTURE_SPEC, `docs/superpowers/specs/`, `docs/superpowers/plans/`, `AGENTS.md`, `.claude/`. State that AGENTS.md and `.claude/` were added after v1 to capture that workflow.
- [ ] **Step 2: Verify:** every relative link in the section resolves (`ls` each path). `npm test && npm run typecheck` pass.
- [ ] **Step 3: Commit:** `git add README.md && git commit -m "docs: how Gloss was built with AI agents"`
