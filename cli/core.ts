// Pure parts of the gloss CLI: no network, files or process access, so they can be unit-tested.
import type { BatchAddResponse, CheckWordsResponse, WordInput } from '../src/shared/api.ts'
import type { PartOfSpeech } from '../src/shared/types.ts'

export interface SimpleWord {
  text: string
  description: string
  partOfSpeech?: PartOfSpeech
  examples?: string[]
  alsoAccept?: string[]
}

export type Command =
  | { kind: 'check'; words: string[] | 'stdin'; json: boolean }
  | { kind: 'add'; source: { words: SimpleWord[] } | { file: string } | 'stdin'; json: boolean }
  | { kind: 'help' }

export class UsageError extends Error {}

const VALUE_OPTIONS: readonly string[] = ['--pos', '--example', '--also', '--file']
const PARTS_OF_SPEECH: readonly string[] = ['noun', 'verb', 'adjective', 'adverb', 'phrase', 'other']

export const HELP = `gloss: check and add words in your Gloss list.

Usage:
  gloss check <word>...            Which words are already in the list.
  gloss check -                    Same, reading one word per line from stdin.
  gloss add <word> <description> [--pos <part>] [--example <sentence>]... [--also <form>]...
                                   Add one word with one meaning.
  gloss add --file <words.json>    Add many words from a JSON file.
  gloss add -                      Same, reading the JSON from stdin.
  gloss help                       Show this help.

Options:
  --json        Print the server's JSON response instead of text.
  --pos         Part of speech: ${PARTS_OF_SPEECH.join(', ')}.
  --example     An example sentence. Repeat for more.
  --also        Another accepted form, e.g. an irregular past tense. Repeat for more.

JSON for "add --file" and "add -": an array, at most 50 words per call.
  [
    {
      "text": "rotten",
      "description": "decayed, spoiled [гнилий]",
      "partOfSpeech": "adjective",
      "examples": ["The apples were rotten."],
      "alsoAccept": []
    }
  ]
  "text" and "description" are required. Text in [square brackets] in a description is a
  translation hint. Words already in the list are skipped and reported, never changed.

Output (text mode):
  check:  "known: <word>" or "new: <word>", one per line, in input order.
  add:    "added: <word>", "skipped: <word> (already in list)" or "skipped: <word> (repeated)".

Configuration:
  gloss.config.json     In the repo root, git-ignored: { "url": "https://gloss.<subdomain>.workers.dev" }.
                        Copy gloss.config.example.json to start.
  GLOSS_URL             Overrides the config url, e.g. GLOSS_URL=http://localhost:5173 for npm run dev.
  GLOSS_CLIENT_ID       Access service token client ID (default: macOS Keychain,
  GLOSS_CLIENT_SECRET   service "gloss-cli", accounts "client-id" and "client-secret").
                        Not needed for localhost.

Exit codes: 0 success, 1 request failed, 2 usage or setup error.`

export function parseArgs(argv: string[]): Command {
  // --json is a flag unless it is the value of an option such as --example.
  const isFlag = (a: string, i: number) => a === '--json' && !VALUE_OPTIONS.includes(argv[i - 1] ?? '')
  const json = argv.some(isFlag)
  const args = argv.filter((a, i) => !isFlag(a, i))
  const [command, ...rest] = args
  if (command === undefined || command === 'help' || command === '--help' || command === '-h') return { kind: 'help' }

  if (command === 'check') {
    if (rest.length === 0) throw new UsageError('check needs at least one word, or - to read stdin')
    if (rest.length === 1 && rest[0] === '-') return { kind: 'check', words: 'stdin', json }
    const unknown = rest.find((a) => a.startsWith('--'))
    if (unknown) throw new UsageError(`unknown option for check: ${unknown}`)
    return { kind: 'check', words: rest, json }
  }

  if (command === 'add') {
    if (rest.length === 1 && rest[0] === '-') return { kind: 'add', source: 'stdin', json }
    if (rest[0] === '--file') {
      if (rest.length !== 2) throw new UsageError('add --file needs exactly one file path')
      return { kind: 'add', source: { file: rest[1]! }, json }
    }
    return { kind: 'add', source: { words: [parseOneWord(rest)] }, json }
  }

  throw new UsageError(`unknown command: ${command}`)
}

function parseOneWord(args: string[]): SimpleWord {
  const positional: string[] = []
  const examples: string[] = []
  const alsoAccept: string[] = []
  let partOfSpeech: PartOfSpeech | undefined
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!
    if (!a.startsWith('--')) {
      positional.push(a)
      continue
    }
    const value = args[++i]
    if (value === undefined) throw new UsageError(`${a} needs a value`)
    if (a === '--pos') {
      if (!PARTS_OF_SPEECH.includes(value)) throw new UsageError(`--pos must be one of ${PARTS_OF_SPEECH.join(', ')}`)
      partOfSpeech = value as PartOfSpeech
    } else if (a === '--example') examples.push(value)
    else if (a === '--also') alsoAccept.push(value)
    else throw new UsageError(`unknown option for add: ${a}`)
  }
  if (positional.length !== 2) throw new UsageError('add needs a word and a description (quote the description)')
  const word: SimpleWord = { text: positional[0]!, description: positional[1]! }
  if (partOfSpeech) word.partOfSpeech = partOfSpeech
  if (examples.length) word.examples = examples
  if (alsoAccept.length) word.alsoAccept = alsoAccept
  return word
}

export function parseWordList(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '')
}

const isStringArray = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string')

export function parseSimpleWords(json: string): SimpleWord[] {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new UsageError('the words JSON is not valid JSON')
  }
  if (!Array.isArray(data)) throw new UsageError('the words JSON must be an array')
  data.forEach((item: unknown, i) => {
    const w = item as Record<string, unknown> | null
    const ok =
      typeof w === 'object' &&
      w !== null &&
      typeof w.text === 'string' &&
      typeof w.description === 'string' &&
      (w.partOfSpeech === undefined || (typeof w.partOfSpeech === 'string' && PARTS_OF_SPEECH.includes(w.partOfSpeech))) &&
      (w.examples === undefined || isStringArray(w.examples)) &&
      (w.alsoAccept === undefined || isStringArray(w.alsoAccept))
    if (!ok) {
      throw new UsageError(
        `item ${i} must have string "text" and "description", optional "partOfSpeech" (${PARTS_OF_SPEECH.join(', ')}), and optional string arrays "examples" and "alsoAccept"`,
      )
    }
  })
  return data as SimpleWord[]
}

export function toWordInputs(words: SimpleWord[]): WordInput[] {
  return words.map((w) => ({
    text: w.text,
    meanings: [
      {
        partOfSpeech: w.partOfSpeech ?? null,
        description: w.description,
        examples: w.examples ?? [],
        alsoAccept: w.alsoAccept ?? [],
      },
    ],
  }))
}

export function buildRequest(o: {
  baseUrl: string
  path: string
  body: unknown
  localDate: string
  creds: { id: string; secret: string } | null
}): { url: string; init: RequestInit } {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-Local-Date': o.localDate }
  if (o.creds) {
    headers['CF-Access-Client-Id'] = o.creds.id
    headers['CF-Access-Client-Secret'] = o.creds.secret
  }
  return {
    url: `${o.baseUrl.replace(/\/+$/, '')}${o.path}`,
    init: { method: 'POST', headers, body: JSON.stringify(o.body), redirect: 'manual' },
  }
}

export const CONFIG_FILE = 'gloss.config.json'

export interface Config { url?: string }

/** Parses gloss.config.json. Only non-secret settings live there; the token stays in the Keychain. */
export function parseConfig(text: string): Config {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new UsageError(`${CONFIG_FILE} is not valid JSON`)
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new UsageError(`${CONFIG_FILE} must be an object like { "url": "https://…" }`)
  }
  const { url } = data as { url?: unknown }
  if (url !== undefined && typeof url !== 'string') throw new UsageError(`${CONFIG_FILE}: "url" must be a string`)
  return url === undefined ? {} : { url }
}

export function isLocalUrl(baseUrl: string): boolean {
  const { hostname } = new URL(baseUrl)
  return hostname === 'localhost' || hostname === '127.0.0.1'
}

export function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function formatCheck(r: CheckWordsResponse): string {
  return r.results.map((x) => `${x.known ? 'known' : 'new'}: ${x.text}`).join('\n')
}

export function formatBatch(r: BatchAddResponse): string {
  const lines = [
    ...r.added.map((w) => `added: ${w.text}`),
    ...r.skipped.map((s) => `skipped: ${s.text} (${s.existingWordId === null ? 'repeated' : 'already in list'})`),
  ]
  return lines.length ? lines.join('\n') : 'nothing added'
}
