# Gloss — agent instructions

Single-user vocabulary app: a Vue 3 SPA and a Hono API on one Cloudflare Worker, D1 (SQLite) storage, behind Cloudflare Access. Read [PRODUCT_SPEC.md](PRODUCT_SPEC.md) for behaviour and [ARCHITECTURE_SPEC.md](ARCHITECTURE_SPEC.md) for design before changing either.

`CLAUDE.md` is a symlink to this file. Edit `AGENTS.md` only.

## Commands

```sh
npm test            # vitest: projects `unit` (jsdom) and `worker` (local D1)
npm run typecheck   # vue-tsc -b
npm run build       # vite build (SPA + Worker)
npm run dev         # local dev server, DEV_SKIP_ACCESS on localhost only
npm run gloss -- help   # CLI: check and add words, see docs/cli.md; GLOSS_URL=http://localhost:5173 for dev
npm run build && npx vite preview                      # local preview of the prod build
npx wrangler d1 migrations apply gloss-prod --local    # apply migrations to the dev DB
```

Before saying work is done, run test, typecheck and build, and report the real output (`/verify`).

## Layout

- `src/shared/rules/`: pure functions for every product rule (progression, plan, typo checks, dates). No I/O, no DB, no `Date.now()` without injection.
- `src/worker/`: `routes/` → `services/` → `repositories/` → D1 (ARCHITECTURE_SPEC §7.1).
- `src/app/`: Vue views, components, store, router.
- `cli/`: the `gloss` command. `core.ts` is pure, and `gloss.ts` does the I/O. Runs on Node's built-in TypeScript support, so only erasable syntax and `.ts` import extensions.
- `migrations/NNNN_name.sql`: D1 schema history.
- `tests/shared`, `tests/app`, `tests/cli`: the `unit` project. `tests/worker`: the `worker` project, on a real local D1 with migrations loaded through `TEST_MIGRATIONS`.

## Rules

- Routes parse and validate input, call one service method and shape the JSON. No SQL and no business rules in routes.
- Repositories are the only code with SQL. Raw SQL in typed methods, no ORM and no query builder. Rows are snake_case, domain types are camelCase (`repositories/mappers.ts`).
- Services own use cases and transaction boundaries. Combine writes with D1 `batch()` using the repositories' prepared-statement forms.
- Migrations must stay backward-compatible for one deploy: add tables and columns, never rename or drop in the same release (`/add-migration`).
- Every behaviour change ships with a test: rules in `tests/shared/rules`, API in `tests/worker`, UI in `tests/app`.

## Hard limits

- Never run remote Cloudflare commands: no `wrangler deploy`, no `--remote`, no `d1 create`. The owner manages the Cloudflare account. Agents only write the values the owner hands back into `wrangler.jsonc`.
- No cloud previews. Previews are local only.
- Work on `development`. Commit when a task is done, push only when asked, and never push to `main`. The owner merges `development` → `main` by PR, and Workers Builds deploys `main`.

[.claude/settings.json](.claude/settings.json) blocks the main forms of these commands. Anything it misses still falls under these rules.

## Workflow

New features follow `/new-feature`: design doc in `docs/superpowers/specs/`, the owner approves, plan in `docs/superpowers/plans/`, wait for the owner's "proceed", execute task by task, then `/verify` and the `gloss-reviewer` agent. v1 followed the core of this loop: spec, a plan per milestone (M0–M5, in that folder), then task-by-task execution with review. Only M5 had its own design doc. `/verify` and `gloss-reviewer` were added after v1.

## Commits

Conventional style with a scope: `feat(app): …`, `fix(worker): …`, `docs: …`, `chore: …`. AI-authored commits end with a `Co-Authored-By:` trailer naming the model.
