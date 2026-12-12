#!/usr/bin/env node
// gloss: check and add words in the Gloss list from the command line. See `gloss help`.
import { execFileSync } from 'node:child_process'
import { readFile, realpath } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import {
  CONFIG_FILE,
  HELP,
  UsageError,
  buildRequest,
  formatBatch,
  formatCheck,
  isLocalUrl,
  localDate,
  parseArgs,
  parseConfig,
  parseSimpleWords,
  parseWordList,
  toWordInputs,
} from './core.ts'

export interface Deps {
  fetch: (url: string, init: RequestInit) => Promise<Response>
  env: Record<string, string | undefined>
  readStdin: () => Promise<string>
  readFile: (path: string) => Promise<string>
  /** Contents of gloss.config.json in the repo root, or null if it doesn't exist. */
  readConfig: () => Promise<string | null>
  /** Reads `account` from the Keychain service "gloss-cli"; null if missing. */
  keychain: (account: 'client-id' | 'client-secret') => string | null
  now: () => Date
  out: (s: string) => void
  err: (s: string) => void
}

const KEYCHAIN_SERVICE = 'gloss-cli'

const MISSING_CREDS = `No Access service token found.
Store it in the macOS Keychain:
  security add-generic-password -s ${KEYCHAIN_SERVICE} -a client-id -w '<client id>'
  security add-generic-password -s ${KEYCHAIN_SERVICE} -a client-secret -w '<client secret>'
or set GLOSS_CLIENT_ID and GLOSS_CLIENT_SECRET.`

const ACCESS_REFUSED =
  'Access rejected the service token: check it in the Keychain and the Access policy (Service Auth).'

export async function run(argv: string[], deps: Deps): Promise<number> {
  let command
  try {
    command = parseArgs(argv)
  } catch (e) {
    if (e instanceof UsageError) {
      deps.err(`${e.message}\nRun "gloss help" for usage.`)
      return 2
    }
    throw e
  }
  if (command.kind === 'help') {
    deps.out(HELP)
    return 0
  }

  let baseUrl = deps.env.GLOSS_URL
  if (!baseUrl) {
    const text = await deps.readConfig()
    if (text !== null) {
      try {
        baseUrl = parseConfig(text).url
      } catch (e) {
        if (e instanceof UsageError) {
          deps.err(e.message)
          return 2
        }
        throw e
      }
    }
  }
  if (!baseUrl) {
    deps.err(`No Gloss URL: copy gloss.config.example.json to ${CONFIG_FILE} in the repo root and set "url", or set GLOSS_URL.`)
    return 2
  }
  let parsedUrl: URL
  try {
    parsedUrl = new URL(baseUrl)
  } catch {
    deps.err('The Gloss URL is not a valid URL, e.g. https://gloss.<subdomain>.workers.dev')
    return 2
  }
  let creds: { id: string; secret: string } | null = null
  if (!isLocalUrl(baseUrl)) {
    if (parsedUrl.protocol !== 'https:') {
      deps.err('The Gloss URL must use https for anything but localhost, so the token is never sent in clear text')
      return 2
    }
    const id = deps.env.GLOSS_CLIENT_ID || deps.keychain('client-id')
    const secret = deps.env.GLOSS_CLIENT_SECRET || deps.keychain('client-secret')
    if (!id || !secret) {
      deps.err(MISSING_CREDS)
      return 2
    }
    creds = { id, secret }
  }

  let path: string
  let body: unknown
  try {
    if (command.kind === 'check') {
      const words = command.words === 'stdin' ? parseWordList(await deps.readStdin()) : command.words
      if (words.length === 0) throw new UsageError('no words given on stdin')
      path = '/api/words/check'
      body = { words }
    } else {
      const src = command.source
      const words =
        src === 'stdin'
          ? parseSimpleWords(await deps.readStdin())
          : 'file' in src
            ? parseSimpleWords(await deps.readFile(src.file))
            : src.words
      if (words.length === 0) throw new UsageError('no words to add')
      path = '/api/words/batch'
      body = { words: toWordInputs(words) }
    }
  } catch (e) {
    if (e instanceof UsageError) {
      deps.err(e.message)
      return 2
    }
    const code = (e as { code?: unknown }).code
    deps.err(`could not read input${typeof code === 'string' ? ` (${code})` : ''}`)
    return 2
  }

  const { url, init } = buildRequest({ baseUrl, path, body, localDate: localDate(deps.now()), creds })
  let res: Response
  try {
    res = await deps.fetch(url, init)
  } catch (e) {
    // Only the error code: messages from fetch could echo request details.
    const code = (e as { cause?: { code?: unknown } }).cause?.code
    deps.err(`could not reach ${new URL(url).origin}${typeof code === 'string' ? ` (${code})` : ''}`)
    return 1
  }

  const isJson = (res.headers.get('content-type') ?? '').includes('application/json')
  if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400) || !isJson) {
    deps.err(ACCESS_REFUSED)
    return 1
  }
  let data: Record<string, unknown>
  try {
    data = (await res.json()) as Record<string, unknown>
  } catch {
    deps.err(`unexpected response (status ${res.status})`)
    return 1
  }
  if (!res.ok) {
    const issues = Array.isArray(data.issues) ? data.issues.map((i) => `  ${String(i)}`) : []
    deps.err([`error: ${String(data.error ?? res.status)}`, ...issues].join('\n'))
    return 1
  }
  if (command.json) deps.out(JSON.stringify(data, null, 2))
  else deps.out(command.kind === 'check' ? formatCheck(data as never) : formatBatch(data as never))
  return 0
}

function keychain(account: string): string | null {
  try {
    const value = execFileSync('security', ['find-generic-password', '-s', KEYCHAIN_SERVICE, '-a', account, '-w'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    return value || null
  } catch {
    return null
  }
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}

async function isMain(): Promise<boolean> {
  if ((import.meta as { main?: boolean }).main !== undefined) return (import.meta as { main?: boolean }).main === true
  const entry = process.argv[1]
  if (!entry) return false
  return (await realpath(entry).catch(() => entry)) === fileURLToPath(import.meta.url)
}

if (await isMain()) {
  process.exitCode = await run(process.argv.slice(2), {
    fetch: (url, init) => fetch(url, init),
    env: process.env,
    readStdin,
    readFile: (path) => readFile(path, 'utf8'),
    readConfig: () =>
      readFile(new URL(`../${CONFIG_FILE}`, import.meta.url), 'utf8').catch((e: { code?: string }) => {
        if (e.code === 'ENOENT') return null
        throw e
      }),
    keychain,
    now: () => new Date(),
    out: (s) => process.stdout.write(`${s}\n`),
    err: (s) => process.stderr.write(`${s}\n`),
  })
}
