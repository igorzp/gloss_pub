export class ApiError extends Error {
  kind: 'network' | 'unauthorized' | 'http'
  status?: number

  constructor(kind: 'network' | 'unauthorized' | 'http', status?: number) {
    super(status === undefined ? kind : `${kind} ${status}`)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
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
}

export async function apiFetch<T>(path: string, init?: RequestInit, deps: ApiDeps = {}): Promise<T> {
  const doFetch = deps.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
  const reload = deps.reload ?? (() => location.reload())
  const today = deps.today ?? localDate

  const headers = new Headers(init?.headers)
  headers.set('X-Local-Date', today())

  let res: Response
  try {
    res = await doFetch(path, { ...init, headers, redirect: 'manual' })
  } catch (e) {
    if (e instanceof TypeError) throw new ApiError('network')
    throw e
  }

  if (res.type === 'opaqueredirect') {
    reload()
    throw new ApiError('unauthorized')
  }
  if (res.status === 401) throw new ApiError('unauthorized')
  if (!res.ok) throw new ApiError('http', res.status)
  return (await res.json()) as T
}
