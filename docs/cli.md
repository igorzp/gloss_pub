# gloss: the command-line tool

`gloss` checks which words are already in your Gloss list and adds new ones from the terminal. It's handy when one article gives you a batch of unknown words, and an AI agent with a shell (Claude Code) can run it for you.

It can do two things: **check** and **add**. It can't edit, delete or read the whole list, and the access token it uses can't either.

## Setup (once)

### 1. Point it at Gloss

```sh
cp gloss.config.example.json gloss.config.json
```

Set `url` in `gloss.config.json` (repo root, git-ignored):

```json
{ "url": "https://gloss.<subdomain>.workers.dev" }
```

The CLI finds this file next to its own code, so it works from any folder. The file holds no secrets.

To use the local dev server instead, run `npm run dev` and prefix commands with `GLOSS_URL`, which overrides the file:

```sh
GLOSS_URL=http://localhost:5173 gloss check rotten
```

Localhost needs no token, so you can stop here if you only use dev.

### 2. Create the access token (Cloudflare)

1. Zero Trust → Access → Service Auth → **Create service token**, named `gloss-cli`. Copy the client ID and the client secret. The secret is shown only once.
2. Access → Applications → the Gloss application → Policies → add a policy with action **Service Auth** that includes the `gloss-cli` token.
3. Workers & Pages → `gloss` → Settings → Variables and Secrets → add a **Secret** named `CLI_TOKEN_CLIENT_ID` whose value is the client ID. Use *Secret*, not *Text*: deploys replace text variables with `wrangler.jsonc`, but they keep secrets.

Until this secret is set, the Worker rejects every service token.

### 3. Store the token in the Keychain

```sh
security add-generic-password -s gloss-cli -a client-id -w '<client id>'
security add-generic-password -s gloss-cli -a client-secret -w '<client secret>'
```

The secret lives only here, never in the repo or a dotfile. (`GLOSS_CLIENT_ID` and `GLOSS_CLIENT_SECRET` env vars override the Keychain if you ever need that.)

### 4. Add the `gloss` command

In `~/.zshrc`:

```sh
alias gloss='node ~/personal/gloss/cli/gloss.ts'
```

Then `source ~/.zshrc`. Node 22.18 or newer runs the TypeScript directly, with no build step.

### 5. Check it

```sh
gloss help
gloss check hello
```

## Everyday use

### Check words

```sh
gloss check rotten vivid tenacious
# known: rotten
# new: vivid
# new: tenacious

pbpaste | gloss check -        # one word per line from the clipboard
```

Matching ignores case and extra spaces, like the app's duplicate check. Up to 200 words per call.

### Add one word

```sh
gloss add vivid "very bright and strong [яскравий]" --pos adjective \
  --example "a vivid red dress" --example "vivid memories"
```

- `--pos`: noun, verb, adjective, adverb, phrase or other.
- `--example`: an example sentence. Repeat it for more.
- `--also`: another form that counts as correct when typing, e.g. `--also ran`. Repeat it for more.
- Text in `[square brackets]` in a description is a translation hint, as in the app.

### Add many words

Use `gloss add --file words.json`, or pipe the JSON in with `gloss add -`. Up to 50 words per call:

```json
[
  {
    "text": "tenacious",
    "description": "not giving up easily [наполегливий]",
    "partOfSpeech": "adjective",
    "examples": ["a tenacious defender"],
    "alsoAccept": []
  },
  { "text": "rotten", "description": "decayed, spoiled [гнилий]" }
]
```

`text` and `description` are required, and each word gets one meaning. The words are added all together or not at all.

```
added: tenacious
skipped: rotten (already in list)
```

A word already in your list is skipped and never changed. To give it another meaning, use the app. New words start as **New** and join the Learning queue like words added in the app.

### Options for both commands

- `--json`: print the server's JSON response instead of text.
- `gloss help`: every command, option and the JSON shape.

## With Claude Code

Claude Code can run `gloss` like any command. In a session on your laptop, try:

> Read https://… and pick the words I probably don't know: not everyday words, and skip names. Check them with `gloss check`. For the new ones, write a short, simple English description with the Ukrainian translation in [brackets] and one example from the article. Show me the list and wait for my OK before running `gloss add`.

Claude runs `gloss help` to learn the tool, checks the words and shows you the list. After you approve, it adds them with `gloss add -`. Claude Code also asks your permission before running each command.

## Troubleshooting

| Message | What to do |
|---|---|
| `No Gloss URL: …` | Create `gloss.config.json` (setup step 1) or set `GLOSS_URL`. |
| `No Access service token found` | Run the two `security add-generic-password` commands (step 3). |
| `Access rejected the service token` | The token is wrong or expired, or the Service Auth policy is missing. Service tokens last a year by default. Create a new one and repeat steps 2–3. |
| `error: forbidden` | The token got through Access but asked for something other than check or add. |
| `error: unauthorized` | `CLI_TOKEN_CLIENT_ID` in the Worker is missing or doesn't match the token's client ID (step 2.3). |
| `The Gloss URL must use https …` | Use `https://` for the deployed app. Only localhost may use `http://`. |
| `could not reach …` | Network problem, or the dev server isn't running. |

Exit codes: `0` success, `1` request failed, `2` usage or setup error.

## How it works

- `cli/core.ts` holds the pure parts (arguments, requests, output). `cli/gloss.ts` does the I/O (config, Keychain, network).
- `gloss check` calls `POST /api/words/check`, and `gloss add` calls `POST /api/words/batch` (ARCHITECTURE_SPEC §7).
- Requests carry the token in `CF-Access-Client-Id` and `CF-Access-Client-Secret`. Cloudflare Access turns them into a signed JWT, and the Worker allows that token only on those two endpoints (ARCHITECTURE_SPEC §8.2).
