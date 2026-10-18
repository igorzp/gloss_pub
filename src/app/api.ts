export class ApiError extends Error {
  kind: 'network' | 'unauthorized' | 'http'
  status?: number
  body?: unknown

  constructor(kind: 'network' | 'unauthorized' | 'http', status?: number, body?: unknown) {
    super(status === undefined ? kind : `${kind} ${status}`)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
    this.body = body
  }
}

export function localDate(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export interface ApiDeps {
  fetch?: typeof fetch
  reload?: () => void
  today?: () => string
  storage?: Pick<Storage, 'getItem' | 'setItem'>
  now?: () => number
  timeoutMs?: number
}

export const REQUEST_TIMEOUT_MS = 15_000

const RELOAD_KEY = 'gloss:lastReload'
const RELOAD_MIN_INTERVAL_MS = 30_000
// Fallback when sessionStorage is unavailable: at most one reload per page load.
let reloadedThisPage = false

function defaultStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  return sessionStorage
}

// Reloads (to hit the Access login) unless one happened within the last 30 s.
// Returns true when a reload was triggered.
function guardedReload(reload: () => void, storage: ApiDeps['storage'], now: number): boolean {
  try {
    const s = storage ?? defaultStorage()
    const last = Number(s.getItem(RELOAD_KEY))
    if (Number.isFinite(last) && last > 0 && now - last < RELOAD_MIN_INTERVAL_MS) return false
    s.setItem(RELOAD_KEY, String(now))
  } catch {
    if (reloadedThisPage) return false
    reloadedThisPage = true
  }
  reload()
  return true
}

export async function apiFetch<T>(path: string, init?: RequestInit, deps: ApiDeps = {}): Promise<T> {
  const doFetch = deps.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
  const reload = deps.reload ?? (() => location.reload())
  const today = deps.today ?? localDate
  const now = deps.now ?? Date.now
  const redirected = (): never => {
    guardedReload(reload, deps.storage, now())
    throw new ApiError('unauthorized')
  }

  const headers = new Headers(init?.headers)
  headers.set('X-Local-Date', today())

  // AbortSignal.any needs iOS 17.4+, so chain the caller's signal by hand.
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, deps.timeoutMs ?? REQUEST_TIMEOUT_MS)
  const callerSignal = init?.signal
  const onCallerAbort = () => controller.abort()
  if (callerSignal?.aborted) onCallerAbort()
  else callerSignal?.addEventListener('abort', onCallerAbort)

  try {
    let res: Response
    try {
      res = await doFetch(path, { ...init, headers, redirect: 'manual', signal: controller.signal })
    } catch (e) {
      if (timedOut || e instanceof TypeError) throw new ApiError('network')
      throw e
    }

    if (res.type === 'opaqueredirect') return redirected()
    if (res.status === 401) throw new ApiError('unauthorized')
    // The timer keeps running through the body read, so a stalled body also times out.
    if (!res.ok) {
      let body: unknown
      if ((res.headers.get('content-type') ?? '').includes('json')) {
        try {
          body = await res.json()
        } catch {
          if (timedOut) throw new ApiError('network')
          body = undefined
        }
      }
      throw new ApiError('http', res.status, body)
    }
    // A 2xx that is not JSON is an Access login page, not our API.
    if (!(res.headers.get('content-type') ?? '').includes('json')) return redirected()
    try {
      return (await res.json()) as T
    } catch {
      if (timedOut) throw new ApiError('network')
      return redirected()
    }
  } finally {
    clearTimeout(timer)
    callerSignal?.removeEventListener('abort', onCallerAbort)
  }
}

export function apiJson<T>(method: string, path: string, data?: unknown, deps?: ApiDeps): Promise<T> {
  const init: RequestInit = { method, headers: { 'content-type': 'application/json' } }
  if (data !== undefined) init.body = JSON.stringify(data)
  return apiFetch<T>(path, init, deps)
}
