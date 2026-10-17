import type { LocalDate } from '../types'

const LOCAL_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

export function isLocalDate(s: string): boolean {
  const m = LOCAL_DATE_RE.exec(s)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
}

export function addDays(d: LocalDate, n: number): LocalDate {
  const [y, mo, day] = d.split('-').map(Number)
  const date = new Date(Date.UTC(y, mo - 1, day + n))
  return date.toISOString().slice(0, 10)
}
