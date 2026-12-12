// @vitest-environment node
import { run, type Deps } from '../../cli/gloss.ts'

const SECRET = 's3cr3t'
const PROD = 'https://gloss.example.workers.dev'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function makeDeps(over: Partial<Deps> & { response?: Response } = {}) {
  const out: string[] = []
  const err: string[] = []
  const requests: Array<{ url: string; init: RequestInit }> = []
  const deps: Deps = {
    fetch: async (url, init) => {
      requests.push({ url: String(url), init: init! })
      return over.response ?? json({ results: [] })
    },
    env: { GLOSS_URL: PROD, GLOSS_CLIENT_ID: 'cid', GLOSS_CLIENT_SECRET: SECRET },
    readStdin: async () => '',
    readFile: async () => '[]',
    readConfig: async () => null,
    keychain: () => null,
    now: () => new Date(2026, 11, 11, 9, 0),
    out: (s) => out.push(s),
    err: (s) => err.push(s),
    ...over,
  }
  return { deps, out, err, requests, output: () => out.join('\n') + err.join('\n') }
}

describe('gloss run', () => {
  it('check prints known and new words', async () => {
    const t = makeDeps({
      response: json({ results: [{ text: 'bank', known: true, wordId: 1 }, { text: 'vivid', known: false, wordId: null }] }),
    })
    expect(await run(['check', 'bank', 'vivid'], t.deps)).toBe(0)
    expect(t.out.join('\n')).toBe('known: bank\nnew: vivid')
    expect(t.requests[0]!.url).toBe(`${PROD}/api/words/check`)
    expect(JSON.parse(t.requests[0]!.init.body as string)).toEqual({ words: ['bank', 'vivid'] })
    expect((t.requests[0]!.init.headers as Record<string, string>)['X-Local-Date']).toBe('2026-12-11')
  })

  it('check - reads words from stdin', async () => {
    const t = makeDeps({ readStdin: async () => 'bank\nvivid\n' })
    await run(['check', '-'], t.deps)
    expect(JSON.parse(t.requests[0]!.init.body as string)).toEqual({ words: ['bank', 'vivid'] })
  })

  it('add from a file sends WordInputs to /api/words/batch', async () => {
    const t = makeDeps({
      readFile: async (path) => {
        expect(path).toBe('w.json')
        return '[{"text":"vivid","description":"bright"}]'
      },
      response: json({ added: [{ text: 'vivid' }], skipped: [] }, 201),
    })
    expect(await run(['add', '--file', 'w.json'], t.deps)).toBe(0)
    expect(t.requests[0]!.url).toBe(`${PROD}/api/words/batch`)
    expect(JSON.parse(t.requests[0]!.init.body as string)).toEqual({
      words: [{ text: 'vivid', meanings: [{ partOfSpeech: null, description: 'bright', examples: [], alsoAccept: [] }] }],
    })
    expect(t.out.join('\n')).toBe('added: vivid')
  })

  it('--json prints the raw response', async () => {
    const body = { results: [{ text: 'bank', known: true, wordId: 1 }] }
    const t = makeDeps({ response: json(body) })
    expect(await run(['check', 'bank', '--json'], t.deps)).toBe(0)
    expect(JSON.parse(t.out.join('\n'))).toEqual(body)
  })

  it('localhost sends no Access headers and needs no Keychain', async () => {
    const keychain = vi.fn(() => null)
    const t = makeDeps({ env: { GLOSS_URL: 'http://localhost:5173' }, keychain })
    expect(await run(['check', 'bank'], t.deps)).toBe(0)
    const headers = t.requests[0]!.init.headers as Record<string, string>
    expect(headers['CF-Access-Client-Id']).toBeUndefined()
    expect(headers['CF-Access-Client-Secret']).toBeUndefined()
    expect(keychain).not.toHaveBeenCalled()
  })

  it('remote URL uses env credentials over the Keychain', async () => {
    const keychain = vi.fn(() => 'from-keychain')
    const t = makeDeps({ keychain })
    await run(['check', 'bank'], t.deps)
    const headers = t.requests[0]!.init.headers as Record<string, string>
    expect(headers['CF-Access-Client-Id']).toBe('cid')
    expect(headers['CF-Access-Client-Secret']).toBe(SECRET)
    expect(keychain).not.toHaveBeenCalled()
  })

  it('remote URL falls back to the Keychain', async () => {
    const t = makeDeps({
      env: { GLOSS_URL: PROD },
      keychain: (account) => (account === 'client-id' ? 'kc-id' : 'kc-secret'),
    })
    await run(['check', 'bank'], t.deps)
    const headers = t.requests[0]!.init.headers as Record<string, string>
    expect(headers['CF-Access-Client-Id']).toBe('kc-id')
    expect(headers['CF-Access-Client-Secret']).toBe('kc-secret')
  })

  it('remote URL without credentials exits 2 with setup help', async () => {
    const t = makeDeps({ env: { GLOSS_URL: PROD } })
    expect(await run(['check', 'bank'], t.deps)).toBe(2)
    expect(t.err.join('\n')).toContain('security add-generic-password -s gloss-cli -a client-id')
    expect(t.requests).toHaveLength(0)
  })

  it('redirect from Access exits 1 with the token message', async () => {
    const t = makeDeps({ response: new Response(null, { status: 302, headers: { Location: 'https://x.cloudflareaccess.com/login' } }) })
    expect(await run(['check', 'bank'], t.deps)).toBe(1)
    expect(t.err.join('\n')).toContain('Access rejected the service token')
  })

  it('HTML response exits 1 with the token message', async () => {
    const t = makeDeps({ response: new Response('<html>login</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }) })
    expect(await run(['check', 'bank'], t.deps)).toBe(1)
    expect(t.err.join('\n')).toContain('Access rejected the service token')
  })

  it('server validation error exits 1 and prints the issues', async () => {
    const t = makeDeps({ response: json({ error: 'validation', issues: ['words.0.text: too long'] }, 400) })
    expect(await run(['check', 'bank'], t.deps)).toBe(1)
    expect(t.err.join('\n')).toContain('error: validation')
    expect(t.err.join('\n')).toContain('words.0.text: too long')
  })

  it('network failure exits 1', async () => {
    const t = makeDeps({
      fetch: async () => {
        throw new TypeError('fetch failed')
      },
    })
    expect(await run(['check', 'bank'], t.deps)).toBe(1)
    expect(t.err.join('\n')).toContain('could not reach')
  })

  it('plain http to a remote host exits 2 before sending the secret', async () => {
    const t = makeDeps({ env: { GLOSS_URL: 'http://gloss.example.workers.dev', GLOSS_CLIENT_ID: 'cid', GLOSS_CLIENT_SECRET: SECRET } })
    expect(await run(['check', 'bank'], t.deps)).toBe(2)
    expect(t.err.join('\n')).toContain('https')
    expect(t.requests).toHaveLength(0)
  })

  it('an invalid GLOSS_URL exits 2', async () => {
    const t = makeDeps({ env: { GLOSS_URL: 'gloss.example.dev' } })
    expect(await run(['check', 'bank'], t.deps)).toBe(2)
    expect(t.err.join('\n')).toContain('not a valid URL')
  })

  it('a broken JSON body exits 1', async () => {
    const t = makeDeps({ response: new Response('{"res', { status: 502, headers: { 'Content-Type': 'application/json' } }) })
    expect(await run(['check', 'bank'], t.deps)).toBe(1)
    expect(t.err.join('\n')).toContain('unexpected response (status 502)')
  })

  it('no URL in env or config exits 2 and names the config file', async () => {
    const t = makeDeps({ env: {} })
    expect(await run(['check', 'bank'], t.deps)).toBe(2)
    expect(t.err.join('\n')).toContain('gloss.config.json')
  })

  it('uses the url from gloss.config.json when GLOSS_URL is not set', async () => {
    const t = makeDeps({
      env: { GLOSS_CLIENT_ID: 'cid', GLOSS_CLIENT_SECRET: SECRET },
      readConfig: async () => '{"url":"https://from-config.example.dev"}',
    })
    expect(await run(['check', 'bank'], t.deps)).toBe(0)
    expect(t.requests[0]!.url).toBe('https://from-config.example.dev/api/words/check')
  })

  it('GLOSS_URL overrides the config file', async () => {
    const t = makeDeps({
      env: { GLOSS_URL: 'http://localhost:5173' },
      readConfig: async () => '{"url":"https://from-config.example.dev"}',
    })
    await run(['check', 'bank'], t.deps)
    expect(t.requests[0]!.url).toBe('http://localhost:5173/api/words/check')
  })

  it('an invalid config file exits 2', async () => {
    for (const text of ['{not json', '{"url": 5}', '[]']) {
      const t = makeDeps({ env: {}, readConfig: async () => text })
      expect(await run(['check', 'bank'], t.deps)).toBe(2)
      expect(t.err.join('\n')).toContain('gloss.config.json')
      expect(t.requests).toHaveLength(0)
    }
  })

  it('usage error exits 2 and points to help', async () => {
    const t = makeDeps()
    expect(await run(['check'], t.deps)).toBe(2)
    expect(t.err.join('\n')).toContain('gloss help')
  })

  it('bad words JSON exits 2', async () => {
    const t = makeDeps({ readStdin: async () => '{not json' })
    expect(await run(['add', '-'], t.deps)).toBe(2)
    expect(t.requests).toHaveLength(0)
  })

  it('help prints help and exits 0 without GLOSS_URL', async () => {
    const t = makeDeps({ env: {} })
    expect(await run(['help'], t.deps)).toBe(0)
    expect(t.out.join('\n')).toContain('gloss check')
  })

  it('the secret never appears in stdout or stderr', async () => {
    const responses = [
      new Response(null, { status: 302 }),
      new Response('<html/>', { headers: { 'Content-Type': 'text/html' } }),
      json({ error: 'validation', issues: ['x'] }, 400),
      json({ error: 'internal' }, 500),
      json({ results: [] }),
    ]
    for (const response of responses) {
      const t = makeDeps({ response })
      await run(['check', 'bank', '--json'], t.deps)
      expect(t.output()).not.toContain(SECRET)
    }
    const failing = makeDeps({
      fetch: async () => {
        throw new Error(`boom ${SECRET}`)
      },
    })
    await run(['check', 'bank'], failing.deps)
    expect(failing.output()).not.toContain(SECRET)
  })
})
