import type { LocalDate, Progress } from '../shared/types'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function stageBadge(p: Progress): 'New' | 'Learning L1' | 'Learning L2' | 'Review' | 'Known' {
  switch (p.stage) {
    case 'new':
      return 'New'
    case 'learning':
      return p.level === 2 ? 'Learning L2' : 'Learning L1'
    case 'review':
      return 'Review'
    case 'known':
      return 'Known'
  }
}

export function formatDate(d: LocalDate, today: LocalDate): string {
  const [y, m, day] = d.split('-').map(Number)
  const base = `${MONTHS[m - 1]} ${day}`
  return d.slice(0, 4) === today.slice(0, 4) ? base : `${base}, ${y}`
}
