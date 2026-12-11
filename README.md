# Gloss

A single-user vocabulary web app: a Vue 3 SPA plus a Hono API on one Cloudflare Worker, with D1 (SQLite) storage, behind Cloudflare Access.

See [PRODUCT_SPEC.md](PRODUCT_SPEC.md) and [ARCHITECTURE_SPEC.md](ARCHITECTURE_SPEC.md).

## How this was built

Gloss was built end to end with AI coding agents (Claude Code). I set the product intent, made the decisions and reviewed the work. The agents wrote the specs, the plans, the code and the tests.

1. **Specs.** [PRODUCT_SPEC.md](PRODUCT_SPEC.md) and [ARCHITECTURE_SPEC.md](ARCHITECTURE_SPEC.md) came out of a requirements conversation. The architecture spec marks which choices were mine ("owner's decision") and which the agent proposed for me to check ("my call, please check").
2. **One plan per milestone.** v1 shipped as six milestones, M0–M5, from a skeleton behind Cloudflare Access to a full redesign. Each plan in [docs/superpowers/plans/](docs/superpowers/plans/) breaks a milestone into test-first tasks, and the redesign has its own design doc in [docs/superpowers/specs/](docs/superpowers/specs/).
3. **Execution.** Each task went to a fresh subagent, then a review against the spec and plan, before the next task started. A whole-branch review closed the milestone, and its notes went into the next plan (see the end of the M2–M4 plans). Every commit carries a `Co-Authored-By: Claude` trailer.

The agent setup now lives in the repo: [AGENTS.md](AGENTS.md) holds the project rules (`CLAUDE.md` is a symlink to it). [.claude/](.claude/) has the skills (`new-feature`, `add-migration`, `verify`), a `gloss-reviewer` agent, and permission rules that block remote Cloudflare commands and pushes to `main`. These files were added after v1 to write down the workflow the app was built with, and they are what the next features use.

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

## Command-line tool

`gloss` checks and adds words from the terminal, e.g. for a batch of unknown words from one article. `npm run gloss -- help` shows every option and the JSON format.

```sh
gloss check rotten vivid tenacious          # known / new
gloss add rotten "decayed, spoiled [гнилий]" --pos adjective --example "The apples were rotten."
gloss add --file words.json                 # up to 50 words: [{ "text": ..., "description": ... }]
```

Setup:

1. Add a shell alias and the URL to your shell profile:
   ```sh
   alias gloss='node /path/to/gloss/cli/gloss.ts'
   export GLOSS_URL=https://gloss.<subdomain>.workers.dev   # or http://localhost:5173 with npm run dev
   ```
   Against `localhost`, nothing else is needed.
2. For the deployed app, in Zero Trust: Access → Service Auth → create a service token `gloss-cli`. On the Gloss Access application, add a policy with action **Service Auth** that includes that token.
3. Store both halves in the macOS Keychain:
   ```sh
   security add-generic-password -s gloss-cli -a client-id -w '<client id>'
   security add-generic-password -s gloss-cli -a client-secret -w '<client secret>'
   ```
4. Worker `gloss` → Settings → Variables and Secrets → add a **Secret** `CLI_TOKEN_CLIENT_ID` = the client ID. Use a secret, not a text variable: deploys replace text variables with `wrangler.jsonc`, but they keep secrets.

The token can only check and add words (ARCHITECTURE_SPEC §8.2). Service tokens expire after a year by default. When the CLI says "Access rejected the service token", renew it and repeat steps 3–4.

## Restoring data

D1 Time Travel can restore the database to any point up to 7 days back on the free plan:

```sh
npx wrangler d1 time-travel restore gloss-prod --timestamp=<ISO>
```

## iPhone notes

