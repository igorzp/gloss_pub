---
name: add-migration
description: Use when a Gloss change needs a database schema change — a new table, column or index in D1 — or new SQL in a repository.
---

# Add a migration

## 1. The migration file

- The next number after the highest file in `migrations/`, zero-padded: `migrations/NNNN_snake_case_name.sql`.
- Add-only. Create tables, add columns (nullable or with a default), add indexes. Never rename or drop in the same release: Workers Builds applies migrations *before* the new Worker goes live, so the old Worker must keep working against the new schema for one deploy.
- Never edit a migration that has already been committed. Write a new one.

## 2. The repository

- SQL lives only in `src/worker/repositories/*.ts`, in typed methods on the matching repository class. Raw SQL with `?` bindings, no ORM and no query builder.
- Map rows (snake_case) to domain types (camelCase) from `src/shared/types.ts`. Shared mappers live in `repositories/mappers.ts`.
- Reads return domain objects. A write that a service may combine with others also gets a statement form named `…Stmt(...)` that returns a `D1PreparedStatement`, so the service can run it in one `db.batch([...])` (see `SettingsRepository.updateStmt`).

## 3. Tests

- Write the failing test first in `tests/worker/` (for example `repositories.test.ts`, or the API test for the route). It runs against a real local D1. `tests/worker/setup.ts` applies every migration through `TEST_MIGRATIONS`.
- A new table that holds data must also be cleared in the `beforeEach` reset in `tests/worker/setup.ts`, unless deleting `words` already cascades to it.
- Add a `tests/worker/schema.test.ts` case if the constraint matters (unique key, cascade, default).

## 4. Apply locally

```sh
npm test
npx wrangler d1 migrations apply gloss-prod --local
```

Production migrations normally run in Workers Builds after the owner merges to `main`. Remote inspection is allowed. Applying remote migrations directly requires explicit owner approval for that database and migration set.
