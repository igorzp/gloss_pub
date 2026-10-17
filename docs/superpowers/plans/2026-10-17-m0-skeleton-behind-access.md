# M0 — Skeleton Behind Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A deployed, installable Gloss shell (Vue page + Hono API + D1 with the full schema) that only the owner can reach through Cloudflare Access, verified to keep its login on the iPhone Home Screen.

**Architecture:** One Cloudflare Worker serves the built Vue SPA as static assets and handles `/api/*` with Hono. Every `/api/*` request is checked for a valid Cloudflare Access JWT. D1 holds the schema from ARCHITECTURE_SPEC §5. Cloudflare hosts production only; previews run locally.

**Tech Stack:** TypeScript, Vue 3 + Vue Router, Vite + `@cloudflare/vite-plugin`, Hono, `jose`, Cloudflare D1, Wrangler, Vitest + `@cloudflare/vitest-pool-workers`, jsdom.

**Spec:** [ARCHITECTURE_SPEC.md](../../../ARCHITECTURE_SPEC.md) (§2, §3, §5, §8, §10, §11, §12, §14 milestone 0). Product behaviour: [PRODUCT_SPEC.md](../../../PRODUCT_SPEC.md).

## Global Constraints

- Free tier only: no paid Cloudflare features.
- TypeScript everywhere, `strict: true`.
- No auth code in the app beyond verifying the Access JWT. No login screen, no user table.
- No service worker. The PWA is just the manifest and meta tags.
- `DEV_SKIP_ACCESS=true` may skip the JWT check **only** when the request hostname is `localhost` or `127.0.0.1`.
- Access session duration: **1 month** (application and global).
- One Cloudflare environment, production: Worker `gloss`, D1 database `gloss-prod`, binding `DB`. **No preview environment in Cloudflare.** Previews run locally with `npm run build && npx vite preview`.
- `wrangler.jsonc` sets `"preview_urls": false`, so no per-version URLs bypass the configured hostnames.
- **The owner sets up the Cloudflare account, D1, Access and Workers Builds** (Task 5). Agents never run remote `wrangler` commands; they only put the values the owner hands back into config.

## Review Focus

1. **Access session expired mid-use:** the next API call hits a redirect to the Access login. The app should reload into the login page instead of failing silently. Pinned in Task 4 (`apiFetch` opaque-redirect test).
2. **Offline or flaky network on the phone:** the app should show an error and must **not** fall into a reload loop. Pinned in Task 4 (`apiFetch` network-error test).
3. **Unknown API path** (`/api/nope`): should return a JSON 404, never the SPA's `index.html`. Pinned in Task 2.
4. **Forged, expired, or wrong-audience JWT:** should get a 401. Pinned in Task 2.
5. **`DEV_SKIP_ACCESS` accidentally set in a deployed environment:** the JWT must still be required on non-localhost hosts. Pinned in Task 2.

---

### Task 1: Project scaffold (Vue SPA + Worker + test runner)

**Files:**
- Create: `package.json`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.worker.json`, `vite.config.ts`, `wrangler.jsonc`, `vitest.config.ts`, `.gitignore`, `.dev.vars.example`, `index.html`
- Create: `src/app/main.ts`, `src/app/App.vue`, `src/app/router.ts`, `src/app/views/HomeView.vue`
- Create: `src/worker/index.ts` (placeholder `fetch` returning 404 JSON, replaced in Task 2)
- Create: `src/shared/version.ts`
- Test: `tests/shared/version.test.ts`

**Interfaces:**
- Produces: `BUILD_VERSION: string` exported from `src/shared/version.ts`, taken from the Vite `define` constant `__BUILD_VERSION__` (set from `process.env.WORKERS_CI_COMMIT_SHA ?? 'dev'` in `vite.config.ts`).
- Produces: npm scripts `dev`, `build`, `typecheck`, `test`, used by every later task and by Workers Builds.

- [ ] **Step 1: Install dependencies**

Run: `npm init -y && npm i vue vue-router hono jose && npm i -D typescript vite @vitejs/plugin-vue @cloudflare/vite-plugin wrangler vue-tsc vitest @cloudflare/vitest-pool-workers @cloudflare/workers-types jsdom @vue/test-utils`
Expected: installs without errors, and `package-lock.json` is created.

- [ ] **Step 2: Write config**

- `package.json`: `"type": "module"`, scripts `dev: vite`, `build: vite build`, `typecheck: vue-tsc -b`, `test: vitest run`.
- `vite.config.ts`: plugins `vue()` and `cloudflare()`, plus `define: { __BUILD_VERSION__: JSON.stringify(process.env.WORKERS_CI_COMMIT_SHA ?? 'dev') }`.
- `wrangler.jsonc`:
  - `name: "gloss"`, `main: "src/worker/index.ts"`, a current `compatibility_date`, `"preview_urls": false`
  - `assets: { not_found_handling: "single-page-application", run_worker_first: ["/api/*"] }`
  - `d1_databases: [{ binding: "DB", database_name: "gloss-prod", database_id: "<filled in Task 5>", migrations_dir: "migrations" }]`
  - `vars: { ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "" }`
  - No `env` sections.
- `.gitignore`: `node_modules`, `dist`, `.wrangler`, `.dev.vars`.
- `.dev.vars.example`: `DEV_SKIP_ACCESS=true`.
- Two TS projects (app: DOM libs; worker: `@cloudflare/workers-types`), both including `src/shared`.

- [ ] **Step 3: Write the failing test** in `tests/shared/version.test.ts`

```ts
import { BUILD_VERSION } from '../../src/shared/version'
test('build version is a non-empty string', () => {
  expect(typeof BUILD_VERSION).toBe('string')
  expect(BUILD_VERSION.length).toBeGreaterThan(0)
})
```

`vitest.config.ts` defines two projects: `unit` (`tests/shared/**`, `tests/app/**`, environment `jsdom`, same `define` as Vite) and `worker` (added in Task 2).

- [ ] **Step 4: Run it and see it fail**

Run: `npx vitest run tests/shared/version.test.ts`
Expected: FAIL, module `src/shared/version` not found.

- [ ] **Step 5: Implement `src/shared/version.ts`, and a minimal app**

The app is `HomeView` showing the heading "Gloss", with the router at `/` only.

- [ ] **Step 6: Verify**

Run: `npm test && npm run typecheck && npm run build`
Expected: the test passes, typecheck is clean, and the build writes the client assets and the worker bundle to `dist/`. Then run `npm run dev`. Opening the printed URL shows "Gloss", and `/anything` also shows "Gloss" (the SPA fallback).

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "chore: scaffold Vue SPA, Worker and test runner"
```

---

### Task 2: Hono API with Access JWT guard

**Files:**
- Create: `src/worker/app.ts`, `src/worker/env.ts`, `src/worker/access.ts`
- Modify: `src/worker/index.ts` (export `{ fetch: createApp().fetch }`)
- Modify: `vitest.config.ts` (add the `worker` project using `@cloudflare/vitest-pool-workers`, pointing at `wrangler.jsonc`, with miniflare bindings `ACCESS_TEAM_DOMAIN="test.cloudflareaccess.com"` and `ACCESS_AUD="test-aud"`)
- Test: `tests/worker/access.test.ts`, `tests/worker/app.test.ts`

**Interfaces:**
- Consumes: `BUILD_VERSION` (Task 1).
- Produces:
  - `interface Env { DB: D1Database; ACCESS_TEAM_DOMAIN: string; ACCESS_AUD: string; DEV_SKIP_ACCESS?: string }` in `env.ts`
  - `verifyAccessJwt(token: string, opts: { jwks: JWTVerifyGetKey; teamDomain: string; audience: string }): Promise<boolean>` in `access.ts`. Issuer = `https://${teamDomain}`; signature, `exp`, `iss` and `aud` are all checked.
  - `createApp(opts?: { jwks?: JWTVerifyGetKey }): Hono<{ Bindings: Env }>` in `app.ts`. When `opts.jwks` is absent, it uses `createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`))`, cached at module scope per team domain.
  - Routes: `GET /api/health` → `200 { ok: true, version: BUILD_VERSION }` (extended in Task 3). Any other `/api/*` → `404 { error: "not_found" }`. Guard failure → `401 { error: "unauthorized" }`.

- [ ] **Step 1: Write the failing tests**

`tests/worker/access.test.ts`: generate an RS256 key pair with `jose.generateKeyPair`, build a JWKS with `createLocalJWKSet`, and sign tokens with `SignJWT`.
- `valid token → true` (iss `https://test.cloudflareaccess.com`, aud `test-aud`, exp +1h)
- `wrong audience → false`
- `expired token → false`
- `signed by a different key → false`
- `garbage string → false`

`tests/worker/app.test.ts`: use `createApp({ jwks })` with the same local JWKS, plus `env` from `cloudflare:test`, calling `app.request(url, init, env)`.
- `GET https://gloss.example.workers.dev/api/health` without the `Cf-Access-Jwt-Assertion` header → 401 `{ error: "unauthorized" }`
- the same request with a valid token header → 200, `body.ok === true`, `typeof body.version === 'string'`
- `GET /api/nope` with a valid token → 404, JSON `{ error: "not_found" }`, and `content-type` contains `application/json`
- `DEV_SKIP_ACCESS: "true"` + host `localhost` + no token → 200
- `DEV_SKIP_ACCESS: "true"` + host `gloss.example.workers.dev` + no token → 401

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run --project worker`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement `env.ts`, `access.ts`, `app.ts`, `index.ts`**

The guard is Hono middleware on `/api/*`. It reads the token only from the `Cf-Access-Jwt-Assertion` header. `verifyAccessJwt` catches every `jose` error and returns `false`.

- [ ] **Step 4: Run the tests and see them pass**

Run: `npx vitest run`
Expected: all unit and worker tests PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(worker): Hono API with Cloudflare Access JWT guard"
```

---

### Task 3: D1 schema migration and health check

**Files:**
- Create: `migrations/0001_init.sql`
- Create: `tests/worker/setup.ts` (applies migrations in tests)
- Modify: `vitest.config.ts` (in the worker project, read migrations with `readD1Migrations('migrations')` into a `TEST_MIGRATIONS` binding, and set `setupFiles: ['tests/worker/setup.ts']`, which calls `applyD1Migrations(env.DB, env.TEST_MIGRATIONS)`)
- Modify: `src/worker/app.ts` (the health route reads settings)
- Test: `tests/worker/schema.test.ts`, `tests/worker/app.test.ts`

**Interfaces:**
- Produces: tables `words`, `meanings`, `answers`, `daily_plans`, `daily_completions`, `settings`, **exactly as in ARCHITECTURE_SPEC §5** (including `last_asked_date`), with `ON DELETE CASCADE` foreign keys, the four indexes listed there, and one seeded row `settings(id=1, daily_learning=10, queue_size=15)`.
- Produces: `GET /api/health` → `{ ok: true, version: string, db: { dailyLearning: number, queueSize: number } }`.

- [ ] **Step 1: Write the failing tests**

`schema.test.ts`:
- `settings row is seeded`: `SELECT daily_learning, queue_size FROM settings WHERE id = 1` → `{ daily_learning: 10, queue_size: 15 }`
- `deleting a word cascades`: insert a word, a meaning, an answer, a daily_plans row and a daily_completions row for that date. Delete the word. The meanings, answers and daily_plans counts become 0.
- `text_norm is unique`: inserting two words with `text_norm = 'bank'` throws.

`app.test.ts`: the health test expects `body.db` to equal `{ dailyLearning: 10, queueSize: 15 }`.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run --project worker`
Expected: FAIL, `no such table: settings`.

- [ ] **Step 3: Write `migrations/0001_init.sql` and update the health route**

D1 enforces foreign keys by default. The cascade test confirms it.

- [ ] **Step 4: Run them and see them pass**

Run: `npx vitest run`
Expected: PASS. Also run `npx wrangler d1 migrations apply gloss-prod --local`, which applies `0001_init.sql` locally.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(db): initial D1 schema and DB-backed health check"
```

---

### Task 4: Installable app shell and Access-aware API client

**Files:**
- Create: `src/app/api.ts`
- Create: `public/manifest.webmanifest`, `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/apple-touch-icon.png` (180×180; any simple placeholder icon)
- Modify: `index.html` (manifest link, `apple-touch-icon`, `apple-mobile-web-app-capable=yes`, `apple-mobile-web-app-title=Gloss`, `viewport-fit=cover`, theme colour)
- Modify: `src/app/views/HomeView.vue` (calls `/api/health` and shows the version and settings, or the error text with a **Retry** button)
- Modify: `src/app/App.vue` (global CSS with `env(safe-area-inset-*)` padding)
- Test: `tests/app/api.test.ts`

**Interfaces:**
- Produces:
  - `class ApiError extends Error { kind: 'network' | 'unauthorized' | 'http'; status?: number }` in `api.ts`
  - `apiFetch<T>(path: string, init?: RequestInit, deps?: { fetch?: typeof fetch; reload?: () => void; today?: () => string }): Promise<T>` in `api.ts`. Every later frontend call goes through this.
  - `localDate(d?: Date): string` in `api.ts`: the device's local `YYYY-MM-DD`.

Behaviour:
- Always sends `X-Local-Date: localDate()` and uses `redirect: 'manual'`.
- `response.type === 'opaqueredirect'` → call `reload()` once (the Access session expired), and reject with `ApiError('unauthorized')`.
- A thrown `TypeError` → reject with `ApiError('network')`, **without** reloading.
- A 401 → `ApiError('unauthorized')`, without reloading (the guard rejected it; a reload would loop).
- Other non-2xx → `ApiError('http', status)`.
- 2xx → parsed JSON.

- [ ] **Step 1: Write the failing tests** in `tests/app/api.test.ts`

Use a fake `fetch` and a `reload` spy:
- `sends X-Local-Date`: a fake `today` returns `'2026-10-17'`, and the fake fetch sees the header value `'2026-10-17'` and `redirect === 'manual'`
- `returns parsed JSON on 200`
- `opaque redirect triggers one reload and rejects unauthorized`: `{ type: 'opaqueredirect' }` → `reload` is called once, and the error kind is `'unauthorized'`
- `network error does not reload`: the fetch throws `TypeError` → kind `'network'`, `reload` is not called
- `401 does not reload`
- `500 rejects with http status 500`
- `localDate(new Date(2026, 0, 5, 23, 59))` === `'2026-01-05'`

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/app/api.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `api.ts`, the manifest, the meta tags, and the HomeView health display**

Manifest: `name: "Gloss"`, `short_name: "Gloss"`, `start_url: "/"`, `display: "standalone"`, the icons above, plus `background_color` and `theme_color`.

- [ ] **Step 4: Run all checks**

Run: `npm test && npm run typecheck && npm run build`
Expected: all PASS. Then, in `npm run dev` with `.dev.vars` copied from the example, the home page shows `version dev · learning 10 · queue 15`.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(app): installable shell and Access-aware API client"
```

---

### Task 5: Cloudflare provisioning and deploy (owner does it; agent fills in config)

The owner does everything in Cloudflare. The agent only writes the README and puts the values the owner hands back into `wrangler.jsonc`. **Agents never run remote `wrangler` commands.** Execution pauses here until the owner reports back: the D1 `database_id`, the team domain `<team>.cloudflareaccess.com`, the Access application's AUD tag, and the `workers.dev` URL.

**Files:**
- Modify: `wrangler.jsonc` (`database_id`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`)
- Create: `README.md` (local dev, local preview, the owner checklist below, and restore: `npx wrangler d1 time-travel restore gloss-prod --timestamp=<ISO>`)

**Owner checklist** (also copied into the README; the order matters: the first deploy needs the real D1 id, Access on workers.dev needs the Worker to exist, and the AUD only exists after Access is set up):
1. `npx wrangler login`, then `npx wrangler d1 create gloss-prod`. Put the `database_id` in `wrangler.jsonc` and commit.
2. `npx wrangler d1 migrations apply gloss-prod --remote`. Expected: `0001_init.sql` applied.
3. Push the repo to GitHub and connect it in Workers & Pages via Workers Builds, for production branch `main` only, with **non-production branch builds disabled**.
   - Build command: `npm ci && npm test && npm run typecheck && npm run build`
   - Deploy command: `npx wrangler d1 migrations apply gloss-prod --remote && npx wrangler deploy`
   - The first deploy succeeds. The page loads, but the API answers 401 ("Not authorized") until the Access values are set. In this window workers.dev is publicly reachable, but only the app shell is exposed; the API stays 401.
4. Zero Trust: create the organisation on the Free plan, with **One-time PIN**. Enable Access on the `gloss` Worker's workers.dev (Settings → Domains & Routes). Policy **Allow**, **Emails** = the owner's address, session duration **1 month**. Set the global session timeout to **1 month** (Settings → Authentication). Copy the **AUD tag** and note the team domain.
5. Put `ACCESS_TEAM_DOMAIN` (`<team>.cloudflareaccess.com`, no `https://`) and `ACCESS_AUD` into `wrangler.jsonc` vars, commit, push.

- [ ] **Step 1: Write `README.md`** with the sections listed above.
- [ ] **Step 2: Wait for the owner's `database_id`** (checklist step 1), then set it in `wrangler.jsonc` (not a secret).
- [ ] **Step 2b: Wait for the owner's Access values** (checklist step 4: team domain and AUD), then set `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` in `wrangler.jsonc`.
- [ ] **Step 3: Verify locally**: `npm test && npm run typecheck && npm run build`. Expected: PASS.
- [ ] **Step 4: Commit** `git add wrangler.jsonc README.md && git commit -m "chore: production Cloudflare config and README"`. The owner pushes to `main`.
- [ ] **Step 5: Owner verifies the deployment**
  - Opening `https://gloss.<subdomain>.workers.dev` in a private window shows the Access login. After the email PIN, the home page shows the commit SHA version and `learning 10 · queue 15`.
  - `curl -s -o /dev/null -w '%{http_code}' https://gloss.<subdomain>.workers.dev/api/health` → `302` (Access redirect, no data).

---

### Task 6: iPhone Home Screen verification (exit criterion for M0, risk R1)

No code. The owner does this, and the results go in `README.md` under "iPhone notes".

- [ ] **Step 1:** In Safari on the iPhone, open the production URL, then Share → Add to Home Screen. Expected: the Gloss icon appears and opens full screen, with no Safari bars.
- [ ] **Step 2:** Log in with the PIN **inside the installed app**. Expected: the home page shows the version and settings.
- [ ] **Step 3:** Close the app fully. Reopen it after 1 day, and again after at least 7 days. Expected: no login prompt either time.
- [ ] **Step 4:** With the app open, turn on airplane mode and tap Retry. Expected: a network error message, with no reload loop. (Cold-starting the app while offline shows the iOS offline page instead, because there's no service worker, by design.)
- [ ] **Step 5:** Record the results. If the login doesn't survive 7 days, stop and bring it to the owner before M2. The fallbacks are in ARCHITECTURE_SPEC R1.
