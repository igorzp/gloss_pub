# Gloss CLI — design

## Intent

The owner reads articles and finds many unknown words at once. They want to check a batch of candidate words against their list and add the new ones with descriptions, from the laptop, on the real (prod) data. An AI agent with a shell, such as Claude Code, should be able to do the same through Bash: read the article, pick candidates, run `gloss check`, write descriptions, show them to the owner and run `gloss add` after the owner approves.

## Goals

- `gloss check <words…>`: for each word, report whether it is already in the list.
- `gloss add`: add one word from arguments, or many from a JSON file or stdin, in one request. Words already in the list are skipped and reported, not treated as errors.
- Works against prod through Cloudflare Access with a service token, and against `npm run dev` with no token.
- A leaked token can only check and add words. It cannot read the full list, edit or delete.

## Non-goals

- No MCP server, no claude.ai or phone access.
- No AI inside the CLI. Whoever calls it (the owner or an agent) writes the descriptions.
- No editing, deleting or adding meanings to an existing word through the CLI. The app does that.
- No publishing to npm. The CLI runs from the repo.

## Approaches considered (token scope)

- **A. The token can do everything the owner's login can.** No Worker changes, but a leaked token exposes and can wipe the whole list.
- **B. The Worker limits the service token to two endpoints** (picked by the owner). Tested in code.
- **C. B plus a separate Access application for the two paths.** Locks it down at Access as well, but adds dashboard setup for little gain over B.

## Design

### 1. Two new endpoints

Both live under `/api` and behave like the other routes: JSON in and out, `X-Local-Date` required, route → `WordService` → `WordRepository`.

**`POST /api/words/check`**

- Body: `{ words: string[] }`, 1–200 items, each 1–100 characters after trimming.
- Matching uses `normalizeAnswer` against `words.text_norm`, the same rule the duplicate check uses, so `Rotten`, ` rotten ` and `rotten` all match.
- Response: `{ results: Array<{ text: string; known: boolean; wordId: number | null }> }`, in request order, with `text` echoed back as sent.
- One SQL query for the whole list. *My call:* pass the normalised words as one JSON parameter and use `json_each(?)` to avoid D1's limit on bound parameters.

**`POST /api/words/batch`**

- Body: `{ words: WordInput[] }`, 1–50 items, each validated by the existing `wordInputSchema`.
- Response `201`: `{ added: Word[]; skipped: Array<{ text: string; existingWordId: number | null }> }`.
- A word is skipped if its normalised text is already in the list (`existingWordId` set) or appears earlier in the same request (`existingWordId: null`, first one wins). *My call.*
- All non-skipped words and their meanings are inserted in one D1 `batch()`, so either all are added or none.
- *My call:* if a concurrent add makes the batch hit the unique constraint, the service re-checks once and retries with the new skips. A second failure returns `500`.
- New words start as New and join the Learning queue like words added in the app.

### 2. Caller identity in the Access middleware

`verifyAccessJwt` returns the verified claims instead of `true`/`false`. The `/api/*` middleware then sorts callers into three kinds:

| Claims | Caller | Allowed |
|---|---|---|
| `email` present | the owner, logged in through Access | everything, as today |
| no `email`, `common_name` = `CLI_TOKEN_CLIENT_ID` | the CLI's service token | only `POST /api/words/check` and `POST /api/words/batch`; anything else is `403` |
| anything else | unknown | `401` |

- `CLI_TOKEN_CLIENT_ID` holds the service token's client ID. The owner sets it as a **Secret** in the Cloudflare dashboard (Worker → Settings → Variables and Secrets). Deploys don't remove secrets, and nothing goes in `wrangler.jsonc` or the repo. While it is unset or empty, every service token is rejected.
- `DEV_SKIP_ACCESS` on localhost still skips all of this, so the CLI works against `npm run dev` with no token.
- The `Sec-Fetch-Site` check stays. Node's `fetch` doesn't send that header, so the CLI passes it.

### 3. The CLI

- `cli/gloss.ts`, run by Node's built-in TypeScript support (Node ≥ 22.18; the repo uses 26). No new runtime dependencies.
- Started with `npm run gloss -- <command>`. *My call:* the owner can add a shell alias `gloss`; there's no `npm link`.
- The pure parts (argument parsing, building requests, formatting output) live in separate functions so they can be unit-tested without a network.

Commands:

```sh
gloss check rotten vivid tenacious          # words as arguments
pbpaste | gloss check -                     # or one per line on stdin
gloss add rotten "decayed, spoiled [гнилий]" --pos adjective --example "The apples were rotten."
gloss add --file words.json                 # JSON array of words
gloss add -                                 # same JSON on stdin
gloss --help
```

- The JSON for `add` is an array of `{ text, description, partOfSpeech?, examples?, alsoAccept? }`, one meaning per word. *My call:* simpler for agents than the full `WordInput` shape. The CLI expands it to `WordInput`.
- Output is plain text by default (`known: rotten` / `new: tenacious`; `added: …` / `skipped: … (already in list)`). `--json` prints the server's response as is, for agents.
- `--help` is written for agents as well as people: every command, the JSON shape and an example.
- Exit codes: `0` success, `1` request failed, `2` usage error.

Configuration and secrets:

- `GLOSS_URL`: base URL, e.g. the prod `*.workers.dev` URL, or `http://localhost:5173` for dev. Required, and set in the owner's shell profile rather than in the repo.
- Credentials for any URL other than localhost come from the macOS Keychain: service `gloss-cli`, accounts `client-id` and `client-secret`, read with `security find-generic-password -w`. `GLOSS_CLIENT_ID` and `GLOSS_CLIENT_SECRET` env vars override them. The secret never goes in the repo or a dotfile.
- Every request sends `CF-Access-Client-Id`, `CF-Access-Client-Secret`, `Content-Type: application/json` and `X-Local-Date` (the laptop's local date).
- Requests use `redirect: 'manual'`. A redirect or HTML response means Access refused the token, and the CLI says so ("Access rejected the service token: check it in the Keychain and the Access policy") instead of printing HTML.

### 4. What the owner does in Cloudflare

1. Zero Trust → Access → Service Auth → create a service token named `gloss-cli` (it lasts one year by default).
2. On the Gloss Access application, add a policy with action **Service Auth** that includes that service token.
3. Store both values in the Keychain:
   ```sh
   security add-generic-password -s gloss-cli -a client-id -w '<client id>'
   security add-generic-password -s gloss-cli -a client-secret -w '<client secret>'
   ```
4. Worker → Settings → Variables and Secrets → add a **Secret** `CLI_TOKEN_CLIENT_ID` with the client ID. Nothing needs to be handed back.
5. The CLI works against prod once the Worker change is merged to `main` and deployed. Before then it can be tried against `npm run dev`.

## Tests

- `tests/worker`: `check` (normalisation, order, known/unknown, validation limits); `batch` (adds, skips existing, skips repeats within a request, atomic insert, validation limits, words land in the New queue); middleware (owner JWT reaches everything, service token reaches only the two endpoints and gets `403` elsewhere, wrong `common_name` gets `401`, empty `CLI_TOKEN_CLIENT_ID` rejects all tokens, `DEV_SKIP_ACCESS` unchanged).
- `tests/cli` (new folder in the `unit` project): argument parsing, JSON expansion to `WordInput`, headers including Access and `X-Local-Date`, redirect → clear error, output formats, exit codes. `fetch` and the Keychain read are injected.
- Manual: `npm run dev` and both commands against localhost.

## Docs to update

- ARCHITECTURE_SPEC §7 (the two endpoints) and §8 (the service token and caller kinds).
- PRODUCT_SPEC: a short section on the CLI.
- README or AGENTS.md: how to set up and run `gloss`.

## Left to the builder

- Exact repository method names and SQL.
- Whether `cli/` gets its own `tsconfig` reference so `npm run typecheck` covers it (it must be covered somehow).
- Wording of help text and error messages.
