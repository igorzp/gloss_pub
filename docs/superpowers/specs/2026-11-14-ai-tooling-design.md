# AI tooling for the repo — short design

## Intent

Gloss was built end to end with AI coding agents: spec → per-milestone plan → subagent execution, and every commit is co-authored by Claude. The owner wants the repo to show this to people who open it from their CV. They also want the agent setup to be real, so the next feature uses it too. Nothing should be decorative.

## Goals

- `AGENTS.md` is the single source of agent instructions, and `CLAUDE.md` is a symlink to it, so the tool-neutral file is visibly the source.
- Project skills, one reviewer agent and permission guardrails that encode habits and rules the repo already has.
- A README section that tells how the app was built and links the existing evidence.

## Non-goals and anti-goals

- No hooks and no CI: Workers Builds already runs tests and typecheck on deploy.
- No claims the history can't back up. The new files are dated today, and the README says they were added after v1. The specs, plans and co-authored commits are the evidence for how v1 was built.
- No product code changes.

## Approaches considered

- **A. Instructions only** (AGENTS.md, symlink, README): shows documentation, not a workflow.
- **B. Instructions plus project tooling** (picked by the owner): every piece maps to an existing rule or habit, and the setup stays useful going forward.
- **C. B plus hooks and CI**: duplicates the checks Workers Builds already runs and adds upkeep.

## What gets added

1. **`AGENTS.md`** (root), short and specific:
   - one-paragraph stack summary, with links to PRODUCT_SPEC and ARCHITECTURE_SPEC (not copied from them)
   - commands: `npm test`, `npm run typecheck`, `npm run build`, local preview, local migrations
   - layering rule (ARCHITECTURE_SPEC §7.1): routes → services → repositories; SQL only in repositories, no ORM or query builder; rules in `src/shared/rules` stay pure
   - test layout (unit = `tests/shared` + `tests/app` in jsdom; worker = `tests/worker` on local D1)
   - migrations stay backward-compatible for one deploy
   - hard limits: never run remote wrangler (`--remote`, `deploy`, `d1 create`); the owner does Cloudflare. Work on `development`, push only when asked, never push to `main`.
   - workflow: a plan first in `docs/superpowers/plans/`, wait for the owner's "proceed", then execute
   - commit style (`feat(app): …`, `fix(worker): …`) with the Co-Authored-By trailer
2. **`CLAUDE.md`** is a relative symlink: `CLAUDE.md -> AGENTS.md`.
3. **`.claude/skills/`**:
   - `new-feature`: the spec → plan → "proceed" → subagent-execution loop used for M0–M5, with file naming under `docs/superpowers/`
   - `add-migration`: next-numbered `migrations/NNNN_*.sql`, a typed repository method with raw SQL and snake→camel mapping, a repository test in `tests/worker`, and the backward-compatibility rule
   - `verify`: run test + typecheck + build, report the real output, and point to `vite preview` for manual checks
4. **`.claude/agents/gloss-reviewer.md`**: a read-only reviewer that checks a diff against the AGENTS.md rules (layering, SQL placement, pure rules, tests present, migration compatibility, no remote or prod actions) and reports findings by severity.
5. **`.claude/settings.json`** (committed):
   - allow: `npm test`, `npm run typecheck`, `npm run build`, local `wrangler d1 migrations apply … --local`, read-only git
   - deny: any `wrangler` command with `--remote`, `wrangler deploy`, `wrangler d1 create`, `git push` to `main`
6. **README "How this was built"** section: the AI-driven workflow in a few lines, with links to the specs, `docs/superpowers/plans/`, `AGENTS.md` and `.claude/`. It notes that the agent config was added after v1, to capture the workflow used.

## Left to the builder

- Exact wording and length of each file. Keep AGENTS.md under about 80 lines.
- Exact permission-rule patterns. Check them against the Claude Code settings syntax.
