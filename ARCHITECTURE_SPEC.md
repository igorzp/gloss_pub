# Gloss — Architecture Spec

> How Gloss is built and deployed. Product behaviour is defined in [PRODUCT_SPEC.md](PRODUCT_SPEC.md); this document does not restate it except where the architecture depends on it.
>
> Status: draft for review · 2026-10-17

---

## 1. Intent and constraints

Gloss is a single-user vocabulary app used from an iPhone (installed to the Home Screen) and a Mac browser, with the same data on both.

**Hard constraints**

| Constraint | Consequence |
|---|---|
| Runs on Cloudflare, **free tier only** | Workers + static assets, D1, Cloudflare Access (free plan). No paid add-ons. |
| **Single user, private** | No auth code in the app. Cloudflare Access sits in front of everything. |
| **Online only** (v1) | No service worker caching or offline queue. The installable manifest is the only "PWA" part. |
| SQLite is enough | Cloudflare D1 (SQLite). |
| Owner is a Python developer, new to Cloudflare and to frontend frameworks | Few moving parts, mainstream tools, the rules logic isolated and heavily tested. |

**Goals for the architecture**

- One source of truth for progress, so the phone and the Mac never disagree.
- Instant feedback while answering (no network wait to say "Correct" / "Almost").
- The learning rules (answer checking, typo detection, blanking, progression, scheduling) are written **once**, as pure functions with unit tests, and used by both the browser and the API.

**Anti-goals**

- Anything that needs a paid plan, a second cloud provider, or a server to babysit.
- A login screen or user table inside the app.
- Progress logic duplicated between client and server, or decided by the client alone.

---

## 2. Stack

| Layer | Choice | Why |
|---|---|---|
| Language | **TypeScript** everywhere | Cloudflare's primary runtime language. One language lets the rules module be shared by client and server. (Python Workers exist but are the less mature path; Pages Functions do not support Python.) |
| Frontend | **Vue 3** (`<script setup>`, Composition API) + **Vue Router**, built with **Vite** | Chosen by the owner over React: HTML-like templates and simple reactive state suit a small app with an interactive card flow. Single-page app, no server rendering (nothing to index, everything is behind Access). |
| State | Plain Vue `reactive`/`ref` store modules | Pinia not needed at this size. Builder may add it if the store grows. |
| Backend | **Cloudflare Worker** with **static assets** | One deployable: the Worker serves the built Vue app as static assets and handles `/api/*`. See §2.1. |
| HTTP routing | **Hono** | Tiny, typed router built for Workers. |
| Database | **Cloudflare D1** | SQLite. Migrations via `wrangler d1 migrations`. |
| DB access | **Repositories + services** (§7.1), no ORM | Route handlers never touch SQL. Repositories own the queries, and services own the business operations. D1 `batch()` gives atomic multi-statement writes. |
| Auth | **Cloudflare Access** (Zero Trust free plan) | Allows only the owner's email. |
| Speech | Browser **Web Speech API** (`speechSynthesis`) | Device voices, no cost, no server. |
| Tests | **Vitest** for the rules module and the frontend; **@cloudflare/vitest-pool-workers** for API tests against a local D1 | Runs the real Workers runtime locally. |
| Deploy | Cloudflare **Workers Builds** connected to the GitHub repo | Push to `main` deploys production. There is no cloud preview; previews run locally (§12). |

### 2.1 Workers with static assets instead of Cloudflare Pages *(my call, please check)*

The owner asked for Cloudflare Pages. Cloudflare now steers new full-stack projects to **Workers with static assets**. It has the same free tier, static asset requests are free in both, and it is where Cloudflare is investing (Pages lacks Workers Logs, gradual deployments, and some newer features, and Cloudflare publishes Pages → Workers migration guides). For this app the difference is small. The plan uses Workers. Switching to Pages would only change the deploy config, not the code.

### 2.2 Free-tier budget

| Limit (free plan) | Gloss usage (one user) |
|---|---|
| Workers: 100,000 requests/day | Tens to low hundreds per day. |
| Workers: ~10 ms CPU per request | Requests are small queries plus JSON. The largest is the bootstrap payload (§5.1). See risk R3. |
| D1: 5 M rows read/day, 100 k rows written/day | One session ≈ 40 answers × ~3 writes. Far below. |
| D1: 500 MB per database, 5 GB per account | Thousands of meanings ≈ a few MB. |
| D1 Time Travel: 7 days point-in-time restore | The v1 backup story (§9). |
| Access: free for up to 50 users | 1 user. |

If a daily D1 limit is ever exceeded, queries fail until 00:00 UTC. The app shows an error, and no data is lost.

---

## 3. System overview

```
 iPhone (Home Screen app) ─┐
                           ├─ HTTPS ─► Cloudflare Access ─► Worker
 Mac (browser) ────────────┘          (email allow-list)    ├─ static assets: Vue app
                                                            └─ /api/* (Hono) ──► D1 (SQLite)
                                                                   │
                                          shared/rules (pure TS) ◄─┴─► also bundled into the Vue app
```

**Division of responsibility**

| Concern | Browser | API |
|---|---|---|
| Answer checking (Correct / Almost / Another word / Wrong) | Runs it for instant feedback | **Re-runs it** on the submitted raw answer; the server's result is final |
| Blanking examples, hint parsing, hint reveal | Yes | — |
| Choosing distractors for Choose mode | Yes | — |
| Stage / level / counts / due dates | Displays them | **Owns them** |
| Building "Today" | Displays it | **Builds and stores it** |
| Statistics | Displays them | Computes them from the answer log |
| Free practice | Entirely client-side, nothing sent | — |
| "Ask again at the end" for wrong answers | Client-side only, not sent | — |
| Pronunciation | Yes | — |

---

## 4. Shared rules module (`src/shared/`)

Pure functions with no I/O, imported by both the Vue app and the Worker. This is where most of the product's complexity lives, and it gets the most tests.

| Function area | Covers (see PRODUCT_SPEC section) |
|---|---|
| `normalizeAnswer` | Unicode NFC, case, trimming, repeated spaces, curly vs straight apostrophes, leading `to ` for verbs (§4 Write) |
| `checkWritten(raw, meaning, allWords)` / `checkChoice(chosenWordId, meaning)` / `toAnswerResult` | Correct / Almost / Another word / Wrong. "Almost" = one-edit Damerau-Levenshtein on 4+ letter targets. "Another word" = the normalized answer matches a *different* word or its also-accept forms (§4). `toAnswerResult` maps a check to what is sent (`null` for Another word) |
| `acceptedForms(word)` | The word's text plus the also-accept forms of all its meanings |
| `blankExamples(examples, forms)` | Whole-word, case-insensitive replacement of the word and its also-accept forms, with the same apostrophe and whitespace folding as `normalizeAnswer` (§3) |
| `splitDescription` / `translationHints` / `stripHints` / `writeHints` | `[...]` translation hints in descriptions, and the Write-mode hints (§3, §4) |
| `promptVariants(meaning, forms, words)` / `pickPrompt(meaning, forms, words, rng, previousPromptKind?)` | The prompts a Choose or Write card can show (description, a blanked example, translation hint only) and a uniform pick by kind excluding the previous kind when alternatives exist (product spec §4 Prompt) |
| `shuffle(items, rng)` | Fisher–Yates on a copy; used by `chooseOptions` and `buildDailyPlan` |
| `chooseOptions(meaning, words, rng)` / `canChoose(words)` | 3 different words, same part of speech preferred, fallback to Write when there are fewer than 4 words (§4 Choose) |
| `applyAnswer(p, {result, usedHint}, today)` → `{progress, counted, transition}` | The progression state machine below (§5) |
| `promoteToLearning(p, today)` | New → Learning L1, `entered_learning_date = today` (§6 step 1) |
| `buildDailyPlan(meanings, settings, today, rng)` → `{promote, items}` | Today's ordered item list (§6). `rng` is used only when `settings.shuffleSession` is on |
| `parseAlsoAccept` / `parseExamples` | Splitting the stored comma-separated also-accept text and one-per-line examples |
| Date helpers | `YYYY-MM-DD` local-date strings and day arithmetic, never `Date` objects with times |

### 4.1 Progression state machine (`applyAnswer`)

Only answers from the daily session reach this. `result` is one of `correct | almost | wrong` (Another word never reaches the server; the user retries). `usedHint` turns `correct` into a non-counting answer. It is set by any Write hint **and by opening the translation hint in Choose mode** (owner's decision), so Level 1 can't be passed by peeking at the translation.

| Stage | correct (no hint), not yet counted today | almost, or correct with hint | wrong |
|---|---|---|---|
| Learning L1 | `levelCorrect += 1`; at 2 → L2, count 0 | no change | `levelCorrect = 0` |
| Learning L2 | `levelCorrect += 1`; at 2 → Review step 1 (due +1 day) | no change | `levelCorrect = 0` |
| Review step *n* | → step *n+1*, due = today + interval; after the 30-day step → Known (due +90) | stay on step, due tomorrow | → Learning L2, count 0 |
| Known | due = today + 90 | due tomorrow | → Learning L2, count 0 |

- Intervals: `[1, 3, 7, 14, 30]` days, counted from the date of the last correct review.
- "At most one counted correct per meaning per day" is enforced with `lastCountedDate`. A second correct answer the same day is stored but doesn't count.
- Lifetime `correctCount` / `wrongCount` and the answer log record every daily-session answer, counted or not. *(my call: "Almost" and hinted answers are logged but count as neither correct nor wrong in the totals, matching the spec's wording.)*
- `transition` reports what an answer changed: `level-up` (L1 → L2), `graduated` (L2 → Review), `step-up` (Review step *n* → *n+1*), `known` (last Review step → Known), `back-to-learning` (wrong in Review/Known), otherwise `null` (including Known rescheduling on a correct answer).
- Also-accept forms apply to **all meanings of a word**, not only the meaning they were entered on. *(controller ruling; owner can revisit.)*

---

## 5. Data model (D1)

```sql
words (
  id            INTEGER PRIMARY KEY,
  text          TEXT NOT NULL,          -- as typed, e.g. "bank"
  text_norm     TEXT NOT NULL UNIQUE,   -- normalizeAnswer(text), for duplicate detection
  created_at    TEXT NOT NULL           -- ISO timestamp
)

meanings (
  id               INTEGER PRIMARY KEY,
  word_id          INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE,
  position         INTEGER NOT NULL,     -- 1, 2, … within the word
  part_of_speech   TEXT,                 -- noun | verb | adjective | adverb | phrase | other | NULL
  description      TEXT NOT NULL,        -- may contain [hints]
  examples         TEXT NOT NULL DEFAULT '',  -- one per line
  also_accept      TEXT NOT NULL DEFAULT '',  -- comma-separated
  created_at       TEXT NOT NULL,

  -- progress (owned by the API)
  stage            TEXT NOT NULL DEFAULT 'new',  -- new | learning | review | known
  level            INTEGER,              -- 1 | 2 while learning
  level_correct    INTEGER NOT NULL DEFAULT 0,
  review_step      INTEGER,              -- 0..4 index into [1,3,7,14,30] while in review
  due_date         TEXT,                 -- YYYY-MM-DD for review/known
  last_counted_date TEXT,                -- YYYY-MM-DD
  learn_next_at    TEXT,                 -- set by "Learn next"; newest first in the queue
  entered_learning_date TEXT,            -- YYYY-MM-DD it last entered Learning
  last_asked_date  TEXT,                 -- YYYY-MM-DD it was last in a daily plan; drives rotation
  first_studied_date TEXT,
  graduated_date   TEXT,
  correct_count    INTEGER NOT NULL DEFAULT 0,
  wrong_count      INTEGER NOT NULL DEFAULT 0
)

answers (                                -- daily-session answers only
  id            TEXT PRIMARY KEY,         -- client-generated UUID (idempotency)
  meaning_id    INTEGER NOT NULL REFERENCES meanings(id) ON DELETE CASCADE,
  local_date    TEXT NOT NULL,
  mode          TEXT NOT NULL,            -- choose | write
  prompt_kind   TEXT,                     -- description | example | translation, NULL if unknown
  raw_answer    TEXT NOT NULL,
  result        TEXT NOT NULL,            -- correct | almost | wrong
  used_hint     INTEGER NOT NULL,         -- 0/1
  counted       INTEGER NOT NULL,         -- 0/1, 1 if it was a countable correct or a wrong answer
  created_at    TEXT NOT NULL
)

daily_plans (
  local_date    TEXT NOT NULL,
  position      INTEGER NOT NULL,
  meaning_id    INTEGER NOT NULL REFERENCES meanings(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL,            -- review | learning | intro (flashcard then choose)
  mode          TEXT NOT NULL,            -- choose | write
  answered_at   TEXT,
  PRIMARY KEY (local_date, position)
)

daily_completions (
  local_date    TEXT PRIMARY KEY,         -- a day whose plan was fully answered; drives the streak
  completed_at  TEXT NOT NULL
)

settings (
  id                 INTEGER PRIMARY KEY CHECK (id = 1),
  daily_learning     INTEGER NOT NULL DEFAULT 10,  -- max Learning cards per daily session
  queue_size         INTEGER NOT NULL DEFAULT 15,  -- max meanings in Learning at once
  shuffle_session    INTEGER NOT NULL DEFAULT 1,   -- 0/1: shuffle the daily plan, reviews and learning mixed
  vary_prompt        INTEGER NOT NULL DEFAULT 1    -- 0/1: Choose/Write cards show one picked prompt
)
```

The product spec's "Daily new / learning count" is **one setting: the total number of Learning cards in a daily session** (owner's decision). It doesn't limit how many New meanings move in per day; only `queue_size` decides that.

Notes:

- Progress lives on the `meanings` row. Editing text never touches those columns, so editing never resets progress. Deleting cascades to `answers` and `daily_plans`.
- Every answer is written with D1 `batch()` (insert answer, update meaning, mark plan item, maybe insert completion), so the write is atomic. The client-generated answer id makes retries safe.
- `vary_prompt` is stored in D1 next to `shuffle_session`, although only the client reads it: both are session behaviour and should match across devices. *(my call)*
- **Pronunciation voice is a per-device setting** stored in `localStorage`, not in D1, because the iPhone and the Mac have different voice lists. *(my call)*
- Indexes: `meanings(stage, due_date)`, `meanings(word_id)`, `answers(meaning_id)`, `answers(local_date)`.

### 5.1 Time zone and "today"

- The browser sends its local date on every request in an `X-Local-Date: YYYY-MM-DD` header. The API uses it for all "today" logic and never derives the date from server time.
- Stored timestamps (`created_at`) are UTC ISO strings and only used for display and ordering.

---

## 6. Daily session lifecycle

1. The app opens and calls `GET /api/today`. This only **reads**: it returns today's plan and position if one exists, otherwise a preview (how many reviews are due and how many Learning meanings are waiting). Opening the app never builds a plan.
2. Tapping **Start** calls `POST /api/today/start`. If no non-empty plan exists for that local date, the API builds one in a single transaction (owner's decision: build on Start, not on open):
   1. **Refill the Learning queue:** while Learning count < `queue_size`, move the next New meaning in (`learn_next_at` first, newest first, then oldest `created_at`). Set `stage=learning, level=1, entered_learning_date=today`. Learning can exceed `queue_size` after wrong reviews send meanings back; promotion then pauses until it drops below `queue_size`.
   2. **Reviews:** Review and Known meanings with `due_date <= today`, oldest due first, up to 30. The rest carry over naturally because they stay due.
   3. **Learning, up to `daily_learning` cards** (owner's decision on selection):
      - **Just moved in first:** meanings that have never been studied (`first_studied_date IS NULL`) always get a place, as `kind=intro` (flashcard, then Choose). If there are more of these than places, "Learn next" meanings go first (newest `learn_next_at` first), then the oldest `entered_learning_date`.
      - **The remaining places rotate:** least recently asked first (`last_asked_date` NULL or oldest), with ties broken by `entered_learning_date`.
      - L1 → Choose, L2 → Write.
   4. **Order:** with `shuffle_session` off, reviews first, then learning. With it on, the same items shuffled together (the service passes `Math.random`; the plan is stored, so it needs no seed). Then an order-preserving pass that keeps two meanings of the same word from being adjacent whenever any such order exists.
   5. Store the plan, and set `last_asked_date = today` on every learning meaning in it.
3. **If the built plan is empty** (nothing due, nothing in Learning), nothing is stored, and the next tap on Start tries again. So words added later in the day can be studied the same day (owner's decision).
4. Once a non-empty plan exists, it is **fixed for the day.** Reopening the app, or switching devices, resumes at the first unanswered item. Graduations and words added after that point affect tomorrow's plan. *(my call: this keeps "each meaning asked once per session" simple and the same on both devices.)*
   Each stored plan item returned by Today or Start includes nullable `previousPromptKind`. An index on `answers(meaning_id, local_date)` supports fetching the latest strictly earlier session for that meaning in the plan query. A missing or unknown type leaves the draw unrestricted.
5. Each answer → `POST /api/answers` → the response returns the updated meaning progress and whether it was counted. The client shows feedback immediately from its own check and reconciles with the server's response.
6. Wrong answers are re-queued **in the client** at the end of the session, as uncounted practice that isn't sent.
7. When the last plan item is answered, the API inserts `daily_completions` for the date. The client shows the summary (correct/wrong, graduated/moved up, streak), computed from that day's `answers` via `GET /api/today/summary`.

**Streak** = consecutive local dates in `daily_completions` ending today or yesterday. *(my call: when Start finds nothing to study, the API records a completion for that day, so a day with nothing to study doesn't break the streak. If words are added and a real plan is built later that day, the day is already counted.)*

---

## 7. API

All routes are under `/api`, JSON in and out, behind Access. All require `X-Local-Date`.

| Method & path | Purpose |
|---|---|
| `GET /api/bootstrap` | All words + meanings (with progress) + settings, in one payload. The client keeps this in memory for search, the word list, answer checking, and distractors. |
| `GET /api/today` | Today's plan and current position if one exists, otherwise a preview of what Start would include. Read-only. |
| `POST /api/today/start` | Build today's plan if no non-empty one exists (§6), then return it. |
| `GET /api/today/summary?date=` | End-of-session summary and streak for `date` (defaults to today). |
| `POST /api/answers` | `{ id, meaningId, mode, rawAnswer \| chosenWordId, usedHint, date, promptKind? }`. The optional prompt type is logged with the answer and never affects grading. The server recomputes the result, applies progression, and returns the updated meaning. |
| `POST /api/words` | Create a word with meanings. On a duplicate `text_norm`, returns `409` with the existing word so the UI can offer "add a meaning instead". |
| `PATCH /api/words/:id` | Edit the spelling. |
| `DELETE /api/words/:id` | Delete a word and its meanings and history. |
| `POST /api/words/:id/meanings` | Add a meaning. |
| `PATCH /api/meanings/:id` | Edit a meaning's text fields (progress untouched). |
| `DELETE /api/meanings/:id` | Delete a meaning (deleting the last meaning deletes the word). |
| `POST /api/meanings/:id/learn-next` | Put a New meaning at the front of the queue. |
| `PUT /api/settings` | Update `daily_learning`, `queue_size`, `shuffle_session`, `vary_prompt`. All four are required; the switches are JSON booleans. |
| `POST /api/words/check` | `{ words: string[] }` (1–200). Returns `{ results: [{ text, known, wordId }] }` in request order, matched on `text_norm`. |
| `POST /api/words/batch` | `{ words: WordInput[] }` (1–50). Adds the new words in one atomic `batch()`, and skips words already in the list or repeated in the request. Returns `201 { added, skipped: [{ text, existingWordId }] }` (`existingWordId` is `null` for a repeat). |

There is no statistics endpoint: the Statistics screen computes per-stage counts and most-missed words client-side from the bootstrap data, and takes the streak from `GET /api/today`.

### 7.1 Worker layering (owner's decision)

```
route (Hono)  →  service  →  repository  →  D1
                    │
                    └─ shared/rules (pure functions)
```

- **Routes** parse and validate input, read `X-Local-Date`, call one service method, and shape the JSON response. No SQL and no business rules.
- **Services** (`WordService`, `SessionService`, `SettingsService`) hold the use cases: "create word or report duplicate", "start today", "record answer". They call the rules module for decisions and repositories for data, and they define transaction boundaries.
- **Repositories** (`WordRepository`, `MeaningRepository`, `AnswerRepository`, `PlanRepository`, `SettingsRepository`) are small typed wrappers around D1. They map rows (`snake_case`) to domain types (`camelCase`) and are the only code that contains SQL. Reads return domain objects. Writes come in two forms: one that runs immediately, and one that returns a D1 prepared statement, so a service can combine several repositories' writes into one atomic `batch()` (for example, "record answer" = insert answer + update meaning + mark plan item + maybe insert completion).
- Each request builds its repositories and services from the D1 binding in a small factory, with no DI framework. Service tests run against a real local D1 through vitest-pool-workers, and rules are tested without any database.

Mutations return the changed entities, and the client patches its in-memory copy. There is no separate sync protocol: each device re-fetches `bootstrap` when the app opens or returns to the foreground (`visibilitychange`), which is enough for one user switching devices.

---

## 8. Security: Cloudflare Access

- A Zero Trust organisation on the free plan, with one Access **self-hosted application** covering the production hostname.
- Policy: **Allow**, include **Emails** = the owner's address. Login method: **One-time PIN** by email (no identity provider to set up).
- **Session duration: 1 month** for both the application session and the global session (the owner's choice; one month is the maximum).
- **Defence in depth:** the Worker verifies the `Cf-Access-Jwt-Assertion` header on every `/api/*` request (signature against the team's public keys, audience = the application's AUD tag) and returns `401` otherwise. This stops data leaking if Access is ever misconfigured or a hostname is left unprotected (such as a `*.workers.dev` URL). The team domain and AUD come from Worker environment variables.
- Locally, `wrangler dev` runs without Access. JWT checking is skipped only when an explicit `DEV_SKIP_ACCESS=true` variable is set, and never in deployed environments.

### 8.1 iPhone Home Screen behaviour

- A Home Screen web app has its own cookie storage, separate from Safari. The owner logs in to Access **once inside the installed app**, then again after each one-month session expiry.
- WebKit's 7-day storage cap applies to script-written storage. The Access cookie is set by the server, and Home Screen apps are treated differently, so a one-month session is expected to hold. **This is unverified and is the first thing milestone 0 tests on a real device** (risk R1).
- When the session has expired, `fetch` calls to `/api/*` get redirected to the Access login page. The client detects a redirected or non-JSON response and reloads the page, which runs the normal Access login flow.

### 8.2 Service token for the CLI

The `gloss` CLI (`cli/`) reaches the deployed app with an Access **service token**. The Access application has a second policy with action **Service Auth** that includes that token. The CLI sends `CF-Access-Client-Id` and `CF-Access-Client-Secret`, and Access passes a JWT to the Worker as usual.

After verifying the JWT, the Worker sorts the caller by its claims (`accessDecision` in `src/worker/access.ts`):

| Claims | Caller | Allowed |
|---|---|---|
| non-empty `email` | the owner, logged in through Access | every route |
| no `email`, `common_name` = `CLI_TOKEN_CLIENT_ID` | the CLI | exactly `POST /api/words/check` and `POST /api/words/batch`; anything else is `403` |
| anything else | unknown | `401` |

- `CLI_TOKEN_CLIENT_ID` is a Worker **secret** the owner sets in the dashboard (Worker → Settings → Variables and Secrets). It is not in `wrangler.jsonc`, and deploys don't remove it. While it is unset or empty, every service token gets `401`.
- If the token leaks, the worst it can do is add words and learn whether a word is in the list. It cannot read the full list, edit or delete.
- The client secret lives only in the owner's macOS Keychain (service `gloss-cli`).
- The owner is recognised by the `email` claim, which the One-time PIN login always sets. A login method that left out `email` would get `401` and would need this check revisited.

---

## 9. Data safety

- **v1:** D1 Time Travel restores the database to any minute in the last 7 days (free plan). Restore runs via `wrangler d1 time-travel restore`. The procedure is documented in the README.
- **Later (product spec §12):** data export. A scheduled `wrangler d1 export` from a GitHub Action into a private repo or artifact would be an easy follow-up, but it's out of v1.

---

## 10. Frontend structure

| Route | Screen |
|---|---|
| `/` | Today: start/resume button, counts due, streak |
| `/session` | The card flow (Flashcard / Choose / Write), feedback, hints, summary |
| `/words` | Word list with search, expandable meanings, actions |
| `/words/new`, `/words/:id/edit` | Add / edit word and meanings |
| `/practice` | Free practice: scope + mode, then the same card components in "practice" mode |
| `/stats` | Statistics |
| `/settings` | Settings, including the per-device voice picker |

- The card components (`FlashCard`, `ChooseCard`, `WriteCard`) take a `meaning` and an `onAnswer` callback and know nothing about sessions. The **daily session** and **free practice** are two thin controllers on top of them. Only the daily-session controller talks to `/api/answers`.
- The 🔊 button goes through a `speak(word)` helper wrapping `speechSynthesis` with the selected voice. iOS needs the first utterance to come from a user tap, which a button press already is.
- PWA: `manifest.webmanifest` (name, icons, `display: standalone`, theme colour), `apple-touch-icon`, and `apple-mobile-web-app-*` meta tags. **No service worker**, since offline is a non-goal.
- Mobile-first layout. Safe-area insets for the iPhone notch and home indicator. The Write input disables autocorrect, autocapitalise and spellcheck.

---

## 11. Repository layout

```
gloss/
├─ PRODUCT_SPEC.md
├─ ARCHITECTURE_SPEC.md
├─ wrangler.jsonc            # Worker, static assets dir, D1 binding, env vars
├─ migrations/               # 0001_init.sql, …
├─ src/
│  ├─ shared/                # rules module (§4) + shared types
│  ├─ worker/                # Hono app + Access JWT check
│  │  ├─ routes/             # thin HTTP handlers
│  │  ├─ services/           # use cases (§7.1)
│  │  └─ repositories/       # the only code with SQL
│  └─ app/                   # Vue app (views, components, store, router)
├─ public/                   # manifest, icons
└─ tests/
   ├─ shared/                # Vitest unit tests (bulk of the tests)
   ├─ worker/                # API tests on vitest-pool-workers + local D1
   └─ app/                   # component tests where useful
```

A single `package.json` and one Vite build (the Cloudflare Vite plugin builds the Vue app and the Worker together).

---

## 12. Environments and deployment

| Environment | How | Data |
|---|---|---|
| Local | `npm run dev` (Vite + Cloudflare plugin, local D1 via Miniflare) | Local SQLite file, seed script |
| Preview | **Local only** (owner's decision): `npm run build && npx vite preview` runs the production build in the local Workers runtime | Local SQLite file, so previews never touch real progress |
| Production | Push to `main` | `gloss-prod` D1 |

- The build runs typecheck and tests before deploying. A failing test blocks the deploy.
- Migrations are applied with `wrangler d1 migrations apply` as part of the production deploy step, before the new Worker version goes live. Migrations must be backward-compatible for one deploy (add columns, never rename or drop them in the same release).
- Hostname: the default `*.workers.dev` subdomain is enough. A custom domain is optional and doesn't change the design.

---

## 13. Testing strategy

- **Rules module:** table-driven tests for every rule in PRODUCT_SPEC §3–§6: normalization cases, each typo kind, "another word", blanking edge cases (punctuation, capitalisation, multi-word phrases), every row of the progression table, the one-counted-per-day rule, plan building (caps, carry-over, refill order, Learn next, no same-word adjacency, intro items always included, rotation of the rest, empty plan rebuilt on the next Start), and the Choose translation hint making an answer not count.
- **API:** a test per route against a real local D1. Answer idempotency (the same id posted twice), cascade deletes, the duplicate-word `409`, JWT rejection.
- **Frontend:** light component tests for the three card types. Manual testing on the iPhone for PWA install and speech.

---

## 14. Milestones

0. **Skeleton behind Access:** a hello-world Worker with static assets and D1, deployed, Access configured, the JWT check in place, installed on the iPhone. Verify that login inside the Home Screen app survives several days (R1).
1. **Rules module** with full tests.
2. **Words:** schema, CRUD API, word list, add/edit screens.
3. **Daily session:** plan building, answers, progression, summary.
4. **Free practice, statistics, settings.**
5. **Polish:** PWA icons, safe areas, speech voice picker, error states.

---

## 15. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | iOS Home Screen app loses the Access session sooner than a month, or the Access login redirect misbehaves in standalone mode | Test first (milestone 0). Fallbacks: shorter but tolerable sessions, or using the app as a Safari bookmark instead of an installed app. |
| R2 | Cloudflare free-tier terms change | Usage is orders of magnitude below the limits. The architecture is standard TS + SQLite, so it's portable. |
| R3 | The bootstrap response gets close to the 10 ms free CPU limit as the list grows | A single query plus JSON for thousands of rows should fit. If not, paginate or cache the bootstrap JSON. Measure in milestone 2 with a seeded 5,000-meaning database. |
| R4 | Client and server disagree on an answer result (version skew after a deploy) | The server's result wins and the client shows it. The client reloads when the API reports a newer build version. |

---

## 16. Left to the builder

- Exact component breakdown, styling approach (plain CSS or a utility framework), and visual design.
- Exact SQL inside repositories, and indexes beyond those listed.
- Error-handling UX details (toasts, retry buttons).
- Whether to add Pinia, if the store outgrows plain modules.
- Seed data for local development.
