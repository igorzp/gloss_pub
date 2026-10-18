import { stripHints } from '../shared/rules/hints'
import type { Word } from '../shared/types'

export interface Stats {
  stages: { new: number; learning: number; review: number; known: number }
  mostMissed: Array<{
    meaningId: number
    wordId: number
    wordText: string
    description: string
    wrongCount: number
    correctCount: number
  }>
  totals: { correct: number; wrong: number }
}

export function computeStats(words: Word[], limit = 10): Stats {
  const stages = { new: 0, learning: 0, review: 0, known: 0 }
  const totals = { correct: 0, wrong: 0 }
  const missed: Stats['mostMissed'] = []
  for (const w of words) {
    for (const m of w.meanings) {
      const p = m.progress
      stages[p.stage]++
      totals.correct += p.correctCount
      totals.wrong += p.wrongCount
      if (p.wrongCount > 0) {
        missed.push({
          meaningId: m.id,
          wordId: w.id,
          wordText: w.text,
          description: stripHints(m.description),
          wrongCount: p.wrongCount,
          correctCount: p.correctCount,
        })
      }
    }
  }
  missed.sort((a, b) => b.wrongCount - a.wrongCount || a.correctCount - b.correctCount || a.meaningId - b.meaningId)
  return { stages, mostMissed: missed.slice(0, limit), totals }
}
