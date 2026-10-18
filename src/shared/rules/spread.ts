/**
 * Order-preserving greedy: repeatedly take the earliest remaining item whose word differs from the
 * previous one and that leaves the remainder arrangeable. Never leaves two same-word items adjacent
 * when some valid order exists; otherwise degrades to the earliest non-conflicting (then earliest) item.
 */
export function spreadSameWord<T extends { wordId: number }>(input: T[]): T[] {
  const remaining = input.slice()
  const cnt = new Map<number, number>()
  for (const it of remaining) cnt.set(it.wordId, (cnt.get(it.wordId) ?? 0) + 1)

  const arrangeableAfter = (x: T): boolean => {
    const r = remaining.length - 1
    const ceil = Math.ceil(r / 2)
    for (const [w, c] of cnt) {
      const after = w === x.wordId ? c - 1 : c
      if (after > ceil) return false
      if (w === x.wordId && after > Math.floor(r / 2)) return false
    }
    return true
  }

  const out: T[] = []
  let prev: number | null = null
  while (remaining.length > 0) {
    let idx = remaining.findIndex((x) => x.wordId !== prev && arrangeableAfter(x))
    if (idx === -1) idx = remaining.findIndex((x) => x.wordId !== prev)
    if (idx === -1) idx = 0
    const [x] = remaining.splice(idx, 1)
    cnt.set(x.wordId, cnt.get(x.wordId)! - 1)
    out.push(x)
    prev = x.wordId
  }
  return out
}
