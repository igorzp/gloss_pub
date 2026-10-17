import { describe, expect, it, vi } from 'vitest'
import { ApiError, apiFetch, localDate } from '../../src/app/api'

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

describe('apiFetch', () => {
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

describe('localDate', () => {
  it('formats device-local date', () => {
    expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
})
