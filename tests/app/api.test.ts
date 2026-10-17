import { describe, expect, it, vi } from 'vitest'
import { ApiError, apiFetch, localDate } from '../../src/app/api'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status })
}

async function failure(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p
  } catch (e) {
    return e as ApiError
  }
  throw new Error('expected rejection')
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
