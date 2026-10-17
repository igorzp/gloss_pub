# Gloss

A single-user vocabulary web app: a Vue 3 SPA plus a Hono API on one Cloudflare Worker, with D1 (SQLite) storage, behind Cloudflare Access.

See [PRODUCT_SPEC.md](PRODUCT_SPEC.md) and [ARCHITECTURE_SPEC.md](ARCHITECTURE_SPEC.md).

## Local development

```sh
npm install
cp .dev.vars.example .dev.vars
npx wrangler d1 migrations apply gloss-prod --local
npm run dev
```

After changing `database_id` in `wrangler.jsonc`, re-run `npx wrangler d1 migrations apply gloss-prod --local`: the local database is keyed by that id.

`npm run dev` prints the local URL. `DEV_SKIP_ACCESS` only works on `localhost` / `127.0.0.1`; opening the dev server from the phone over the LAN gives 401 by design.

Other commands:

```sh
npm test            # vitest
npm run typecheck   # vue-tsc
```

## Local preview of the production build

```sh
npm run build && npx vite preview
```

## First-time Cloudflare setup

Do these once, in this order (the first deploy needs the real D1 id; Access on workers.dev needs the Worker to exist; the AUD only exists after Access is set up).

1. `npx wrangler login`, then `npx wrangler d1 create gloss-prod`. If it asks whether to add the database to your config, answer **No**: saying yes adds a second entry. Instead, replace the placeholder `database_id` in the existing `DB` entry of `wrangler.jsonc` and commit.
2. `npx wrangler d1 migrations apply gloss-prod --remote`. Expected: `0001_init.sql` applied.
3. Push the repo to GitHub and connect it in Workers & Pages via Workers Builds, for production branch `main` only, with **non-production branch builds disabled**.
   - Build command: `npm ci && npm test && npm run typecheck && npm run build`
   - Deploy command: `npx wrangler d1 migrations apply gloss-prod --remote && npx wrangler deploy`
   - The first deploy succeeds. The page loads, but the API answers 401 ("Not authorized") until the Access values are set. In this window workers.dev is publicly reachable, but only the app shell is exposed; the API stays 401.
4. Zero Trust: create the organisation on the Free plan, and add **One-time PIN** as a login method. Then Worker `gloss` → Settings → Domains & Routes → workers.dev → enable Cloudflare Access. In the created Access application: policy **Allow**, include **Emails** = your address, session duration **1 month**. Copy the **AUD tag** and note the team domain. Finally, Zero Trust → Settings → Authentication → global session timeout **1 month**.
5. Put these values in `wrangler.jsonc` (none are secrets), commit and push:
   - `vars.ACCESS_TEAM_DOMAIN`: `<team>.cloudflareaccess.com`, with no `https://`.
   - `vars.ACCESS_AUD`: the AUD tag from step 4.

## Deploying

Push to `main`. Workers Builds runs the tests, applies the migrations and deploys.

## Verifying a deploy

- Open `https://gloss.<subdomain>.workers.dev` in a private window. It shows the Access login. After the email PIN, the home page shows the commit SHA version and `learning 10 · queue 15`.
- `curl -s -o /dev/null -w '%{http_code}' https://gloss.<subdomain>.workers.dev/api/health` should print `302` (Access redirect, no data).

## Restoring data

D1 Time Travel can restore the database to any point up to 7 days back on the free plan:

```sh
npx wrangler d1 time-travel restore gloss-prod --timestamp=<ISO>
```

## iPhone notes

