// @vitest-environment node
import {
  HELP,
  UsageError,
  buildRequest,
  formatBatch,
  formatCheck,
  isLocalUrl,
  localDate,
  parseArgs,
  parseSimpleWords,
  parseWordList,
  toWordInputs,
} from '../../cli/core.ts'

describe('parseArgs', () => {
  it('check with words', () => {
    expect(parseArgs(['check', 'a', 'b'])).toEqual({ kind: 'check', words: ['a', 'b'], json: false })
  })
  it('check from stdin', () => {
    expect(parseArgs(['check', '-'])).toEqual({ kind: 'check', words: 'stdin', json: false })
  })
  it('check without words is a usage error', () => {
    expect(() => parseArgs(['check'])).toThrow(UsageError)
  })
  it('add one word with options', () => {
    const cmd = parseArgs(['add', 'rotten', 'decayed [гнилий]', '--pos', 'adjective', '--example', 'x', '--example', 'y'])
    expect(cmd).toEqual({
      kind: 'add',
      source: { words: [{ text: 'rotten', description: 'decayed [гнилий]', partOfSpeech: 'adjective', examples: ['x', 'y'] }] },
      json: false,
    })
  })
  it('add with --also', () => {
    const cmd = parseArgs(['add', 'run', 'move fast', '--also', 'ran', '--also', 'running'])
    expect(cmd).toMatchObject({ source: { words: [{ alsoAccept: ['ran', 'running'] }] } })
  })
  it('add from a file and from stdin', () => {
    expect(parseArgs(['add', '--file', 'w.json'])).toEqual({ kind: 'add', source: { file: 'w.json' }, json: false })
    expect(parseArgs(['add', '-'])).toEqual({ kind: 'add', source: 'stdin', json: false })
  })
  it('add without a description is a usage error', () => {
    expect(() => parseArgs(['add', 'rotten'])).toThrow(UsageError)
  })
  it('an unknown part of speech is a usage error', () => {
    expect(() => parseArgs(['add', 'rotten', 'x', '--pos', 'verbish'])).toThrow(UsageError)
  })
  it('an unknown option is a usage error', () => {
    expect(() => parseArgs(['add', 'rotten', 'x', '--colour', 'red'])).toThrow(UsageError)
  })
  it('--json anywhere sets json', () => {
    expect(parseArgs(['--json', 'check', 'a'])).toMatchObject({ json: true })
    expect(parseArgs(['add', '-', '--json'])).toMatchObject({ json: true })
  })
  it('--json as an option value is kept as the value', () => {
    const cmd = parseArgs(['add', 'foo', 'desc', '--example', '--json'])
    expect(cmd).toEqual({ kind: 'add', source: { words: [{ text: 'foo', description: 'desc', examples: ['--json'] }] }, json: false })
  })
  it('help forms', () => {
    for (const argv of [[], ['--help'], ['-h'], ['help']]) expect(parseArgs(argv)).toEqual({ kind: 'help' })
  })
  it('an unknown command is a usage error', () => {
    expect(() => parseArgs(['remove', 'x'])).toThrow(UsageError)
  })
})

describe('parseWordList', () => {
  it('one word per line, blanks and spaces dropped', () => {
    expect(parseWordList('rotten\n\n  vivid  \r\ntenacious\n')).toEqual(['rotten', 'vivid', 'tenacious'])
  })
})

describe('parseSimpleWords', () => {
  it('accepts a valid array', () => {
    expect(parseSimpleWords('[{"text":"vivid","description":"bright"}]')).toEqual([{ text: 'vivid', description: 'bright' }])
  })
  it('rejects invalid JSON and non-arrays', () => {
    expect(() => parseSimpleWords('{')).toThrow(UsageError)
    expect(() => parseSimpleWords('{"text":"x"}')).toThrow(UsageError)
  })
  it('names the index of a bad item', () => {
    expect(() =>
      parseSimpleWords('[{"text":"a","description":"b"},{"text":"c","description":"d"},{"text":"e"}]'),
    ).toThrow(/item 2/)
  })
  it('rejects wrong field types', () => {
    expect(() => parseSimpleWords('[{"text":"a","description":"b","examples":"x"}]')).toThrow(/item 0/)
    expect(() => parseSimpleWords('[{"text":"a","description":"b","partOfSpeech":"thing"}]')).toThrow(/item 0/)
  })
})

describe('toWordInputs', () => {
  it('fills defaults', () => {
    expect(toWordInputs([{ text: 'vivid', description: 'bright' }])).toEqual([
      { text: 'vivid', meanings: [{ partOfSpeech: null, description: 'bright', examples: [], alsoAccept: [] }] },
    ])
  })
})

describe('buildRequest', () => {
  const base = { path: '/api/words/check', body: { words: ['a'] }, localDate: '2026-12-11' }
  it('sends Access headers when credentials are given', () => {
    const { url, init } = buildRequest({ ...base, baseUrl: 'https://g.example.dev/', creds: { id: 'cid', secret: 'sec' } })
    expect(url).toBe('https://g.example.dev/api/words/check')
    expect(init.method).toBe('POST')
    expect(init.redirect).toBe('manual')
    expect(init.body).toBe('{"words":["a"]}')
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      'X-Local-Date': '2026-12-11',
      'CF-Access-Client-Id': 'cid',
      'CF-Access-Client-Secret': 'sec',
    })
  })
  it('sends no Access headers without credentials', () => {
    const { init } = buildRequest({ ...base, baseUrl: 'http://localhost:5173', creds: null })
    expect(init.headers).toEqual({ 'Content-Type': 'application/json', 'X-Local-Date': '2026-12-11' })
  })
})

describe('isLocalUrl', () => {
  it('localhost and 127.0.0.1 only', () => {
    expect(isLocalUrl('http://localhost:5173')).toBe(true)
    expect(isLocalUrl('http://127.0.0.1:8787')).toBe(true)
    expect(isLocalUrl('https://gloss.example.workers.dev')).toBe(false)
    expect(isLocalUrl('https://localhost.evil.dev')).toBe(false)
  })
})

describe('localDate', () => {
  it('uses local time', () => {
    expect(localDate(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05')
  })
})

describe('formatting', () => {
  it('formatCheck', () => {
    const out = formatCheck({
      results: [
        { text: 'bank', known: true, wordId: 1 },
        { text: 'vivid', known: false, wordId: null },
      ],
    })
    expect(out).toBe('known: bank\nnew: vivid')
  })
  it('formatBatch', () => {
    const out = formatBatch({
      added: [{ text: 'vivid' } as any],
      skipped: [
        { text: 'bank', existingWordId: 3 },
        { text: 'VIVID', existingWordId: null },
      ],
    })
    expect(out).toBe('added: vivid\nskipped: bank (already in list)\nskipped: VIVID (repeated)')
  })
  it('formatBatch with nothing at all', () => {
    expect(formatBatch({ added: [], skipped: [] })).toBe('nothing added')
  })
})

describe('HELP', () => {
  it('covers commands, options and the JSON shape', () => {
    for (const s of ['check', 'add', '--file', '--json', '--pos', '--example', '--also', 'GLOSS_URL', 'gloss.config.json', '"description"']) {
      expect(HELP).toContain(s)
    }
  })
})
