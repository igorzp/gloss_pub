import { describe, expect, it, vi } from 'vitest'
import { ApiError, REQUEST_TIMEOUT_MS, apiFetch, apiJson, localDate } from '../../src/app/api'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

async function failure(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p
  } catch (e) {
    return e as ApiError
  }
  throw new Error('expected rejection')
}

function memStorage() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

function hanging(): typeof fetch {
  return ((_p: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_r, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    })) as typeof fetch
}

describe('apiFetch', () => {
  it('times out a hanging request as a network error', async () => {
    const err = await failure(apiFetch('/api/x', undefined, { fetch: hanging(), timeoutMs: 10 }))
    expect(err).toBeInstanceOf(ApiError)
    expect(err.kind).toBe('network')
  })

  it('times out a body read that never finishes as a network error, without reloading', async () => {
    for (const status of [200, 500]) {
      const reload = vi.fn()
      const fetch = (async (_p: RequestInfo | URL, init?: RequestInit) => {
        const body = new ReadableStream({
          start(c) {
            init?.signal?.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError')))
          },
        })
        return new Response(body, { status, headers: { 'content-type': 'application/json' } })
      }) as typeof globalThis.fetch
      const err = await failure(apiFetch('/api/x', undefined, { fetch, reload, timeoutMs: 20, storage: memStorage() }))
      expect(err).toBeInstanceOf(ApiError)
      expect(err.kind).toBe('network')
      expect(reload).not.toHaveBeenCalled()
    }
  })

  it('defaults the timeout to 15 s', () => {
    expect(REQUEST_TIMEOUT_MS).toBe(15_000)
  })

  it('rethrows when the caller aborts', async () => {
    const c = new AbortController()
    const p = apiFetch('/api/x', { signal: c.signal }, { fetch: hanging(), timeoutMs: 1000 })
    c.abort()
    const err = await failure(p)
    expect(err).not.toBeInstanceOf(ApiError)
  })

  it('does not abort a request that finishes in time', async () => {
    const r = await apiFetch<{ a: number }>('/api/x', undefined, { fetch: async () => json({ a: 1 }), timeoutMs: 50 })
    expect(r).toEqual({ a: 1 })
  })

  it('sends X-Local-Date', async () => {
    const fetch = vi.fn(async (_p: RequestInfo | URL, init?: RequestInit) => {
      expect(new Headers(init?.headers).get('X-Local-Date')).toBe('2026-10-17')
      expect(init?.redirect).toBe('manual')
      return json({})
    })
    await apiFetch('/api/x', undefined, { fetch: fetch as typeof globalThis.fetch, today: () => '2026-10-17' })
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('returns parsed JSON on 200', async () => {
    const r = await apiFetch<{ a: number }>('/api/x', undefined, { fetch: async () => json({ a: 1 }) })
    expect(r).toEqual({ a: 1 })
  })

  it('opaque redirect triggers one reload and rejects unauthorized', async () => {
    const reload = vi.fn()
    const err = await failure(
      apiFetch('/api/x', undefined, { fetch: async () => ({ type: 'opaqueredirect' }) as Response, reload }),
    )
    expect(err).toBeInstanceOf(ApiError)
    expect(err.kind).toBe('unauthorized')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('2xx non-JSON body triggers one reload and rejects unauthorized', async () => {
    const reload = vi.fn()
    const html = async () => new Response('<html>login</html>', { status: 200, headers: { 'content-type': 'text/html' } })
    const err = await failure(apiFetch('/api/x', undefined, { fetch: html, reload, storage: memStorage(), now: () => 1000 }))
    expect(err.kind).toBe('unauthorized')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('2xx with JSON content-type but unparsable body reloads', async () => {
    const reload = vi.fn()
    const bad = async () => new Response('<html>', { status: 200, headers: { 'content-type': 'application/json' } })
    const err = await failure(apiFetch('/api/x', undefined, { fetch: bad, reload, storage: memStorage(), now: () => 1000 }))
    expect(err.kind).toBe('unauthorized')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('second redirect within 30 s does not reload; after 30 s it does', async () => {
    const reload = vi.fn()
    const storage = memStorage()
    let t = 100_000
    const deps = { fetch: async () => ({ type: 'opaqueredirect' }) as Response, reload, storage, now: () => t }
    expect((await failure(apiFetch('/api/x', undefined, deps))).kind).toBe('unauthorized')
    expect(reload).toHaveBeenCalledTimes(1)
    t += 29_000
    expect((await failure(apiFetch('/api/x', undefined, deps))).kind).toBe('unauthorized')
    expect(reload).toHaveBeenCalledTimes(1)
    t += 2_000
    await failure(apiFetch('/api/x', undefined, deps))
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('when storage throws, still reloads at most once per page load', async () => {
    const reload = vi.fn()
    const storage = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    }
    const deps = { fetch: async () => ({ type: 'opaqueredirect' }) as Response, reload, storage, now: () => 1 }
    expect((await failure(apiFetch('/api/x', undefined, deps))).kind).toBe('unauthorized')
    expect((await failure(apiFetch('/api/x', undefined, deps))).kind).toBe('unauthorized')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('rethrows non-TypeError errors unchanged', async () => {
    const boom = new RangeError('boom')
    await expect(
      apiFetch('/api/x', undefined, {
        fetch: async () => {
          throw boom
        },
      }),
    ).rejects.toBe(boom)
  })

  it('keeps caller headers when merging', async () => {
    const fetch = vi.fn(async (_p: RequestInfo | URL, init?: RequestInit) => {
      const h = new Headers(init?.headers)
      expect(h.get('Content-Type')).toBe('application/json')
      expect(h.get('X-Local-Date')).toBe('2026-10-17')
      expect(init?.method).toBe('POST')
      return json({})
    })
    await apiFetch('/api/x', { method: 'POST', headers: { 'Content-Type': 'application/json' } }, {
      fetch: fetch as typeof globalThis.fetch,
      today: () => '2026-10-17',
    })
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('network error does not reload', async () => {
    const reload = vi.fn()
    const err = await failure(
      apiFetch('/api/x', undefined, {
        fetch: async () => {
          throw new TypeError('Failed to fetch')
        },
        reload,
      }),
    )
    expect(err.kind).toBe('network')
    expect(reload).not.toHaveBeenCalled()
  })

  it('401 does not reload', async () => {
    const reload = vi.fn()
    const err = await failure(apiFetch('/api/x', undefined, { fetch: async () => json({}, 401), reload }))
    expect(err.kind).toBe('unauthorized')
    expect(reload).not.toHaveBeenCalled()
  })

  it('500 rejects with http status 500', async () => {
    const err = await failure(apiFetch('/api/x', undefined, { fetch: async () => json({}, 500) }))
    expect(err.kind).toBe('http')
    expect(err.status).toBe(500)
  })
})

describe('http errors and apiJson', () => {
  it('409 JSON response carries body', async () => {
    const err = await failure(apiFetch('/api/x', undefined, { fetch: async () => json({ error: 'not_new' }, 409) }))
    expect(err.kind).toBe('http')
    expect(err.status).toBe(409)
    expect(err.body).toEqual({ error: 'not_new' })
  })

  it('non-JSON error leaves body undefined', async () => {
    const html = async () => new Response('oops', { status: 500, headers: { 'content-type': 'text/html' } })
    const err = await failure(apiFetch('/api/x', undefined, { fetch: html }))
    expect(err.status).toBe(500)
    expect(err.body).toBeUndefined()
  })

  it('unparsable JSON error leaves body undefined', async () => {
    const bad = async () => new Response('{', { status: 500, headers: { 'content-type': 'application/json' } })
    const err = await failure(apiFetch('/api/x', undefined, { fetch: bad }))
    expect(err.body).toBeUndefined()
  })

  it('apiJson sends method, JSON body and content-type', async () => {
    const fetch = vi.fn(async (_p: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.method).toBe('POST')
      expect(init?.body).toBe(JSON.stringify({ a: 1 }))
      expect(new Headers(init?.headers).get('content-type')).toBe('application/json')
      return json({ ok: true })
    })
    const r = await apiJson('POST', '/api/words', { a: 1 }, { fetch: fetch as typeof globalThis.fetch })
    expect(r).toEqual({ ok: true })
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('apiJson without data sends no body', async () => {
    const fetch = vi.fn(async (_p: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.method).toBe('DELETE')
      expect(init?.body).toBeUndefined()
      return json({})
    })
    await apiJson('DELETE', '/api/words/1', undefined, { fetch: fetch as typeof globalThis.fetch })
    expect(fetch).toHaveBeenCalledOnce()
  })
})

describe('localDate', () => {
  it('formats device-local date', () => {
    expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
})
