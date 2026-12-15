import type { PromptKind } from '../../shared/rules/prompt'
import type { Transition } from '../../shared/rules/progression'
import type { AnswerResult, CardMode, LocalDate } from '../../shared/types'

export interface StoredAnswer {
  id: string
  meaningId: number
  localDate: LocalDate
  result: AnswerResult
  counted: boolean
  transition: Transition
}

export interface NewAnswer {
  id: string
  meaningId: number
  localDate: LocalDate
  promptKind?: PromptKind
  mode: CardMode
  rawAnswer: string
  result: AnswerResult
  usedHint: boolean
  counted: boolean
  transition: Transition
  createdAt: string
}

export class AnswerRepository {
  constructor(private readonly db: D1Database) {}

  async findById(id: string): Promise<StoredAnswer | null> {
    const r = await this.db
      .prepare('SELECT id, meaning_id, local_date, result, counted, transition FROM answers WHERE id = ?')
      .bind(id)
      .first<{ id: string; meaning_id: number; local_date: string; result: string; counted: number; transition: string | null }>()
    return r
      ? {
          id: r.id,
          meaningId: r.meaning_id,
          localDate: r.local_date,
          result: r.result as AnswerResult,
          counted: r.counted === 1,
          transition: r.transition as Transition,
        }
      : null
  }

  /** Whether an answer is stored for this plan item (unique on local_date, meaning_id). */
  async existsForItem(date: LocalDate, meaningId: number): Promise<boolean> {
    const row = await this.db
      .prepare('SELECT 1 AS x FROM answers WHERE local_date = ? AND meaning_id = ?')
      .bind(date, meaningId)
      .first()
    return row !== null
  }

  insertStmt(a: NewAnswer): D1PreparedStatement {
    return this.db
      .prepare(
        `INSERT INTO answers (id, meaning_id, local_date, mode, raw_answer, result, used_hint, counted, transition, created_at, prompt_kind)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(a.id, a.meaningId, a.localDate, a.mode, a.rawAnswer, a.result, a.usedHint ? 1 : 0, a.counted ? 1 : 0, a.transition, a.createdAt, a.promptKind ?? null)
  }

  async summaryForDate(date: LocalDate): Promise<{
    counts: { correct: number; hinted: number; wrong: number; almost: number }
    transitions: Array<{ meaningId: number; wordText: string; transition: Exclude<Transition, null> }>
  }> {
    const [countRows, transitionRows] = await this.db.batch([
      this.db
        .prepare(
          `SELECT result, used_hint, COUNT(*) AS n FROM answers WHERE local_date = ? GROUP BY result, used_hint`,
        )
        .bind(date),
      this.db
        .prepare(
          `SELECT a.meaning_id, w.text, a.transition FROM answers a
           JOIN meanings m ON m.id = a.meaning_id JOIN words w ON w.id = m.word_id
           WHERE a.local_date = ? AND a.transition IS NOT NULL ORDER BY a.created_at, a.id`,
        )
        .bind(date),
    ])
    const counts = { correct: 0, hinted: 0, wrong: 0, almost: 0 }
    for (const r of countRows!.results as Array<{ result: AnswerResult; used_hint: number; n: number }>) {
      if (r.result === 'correct' && r.used_hint === 1) counts.hinted += r.n
      else counts[r.result] += r.n
    }
    const transitions = (transitionRows!.results as Array<{ meaning_id: number; text: string; transition: string }>).map(
      (r) => ({ meaningId: r.meaning_id, wordText: r.text, transition: r.transition as Exclude<Transition, null> }),
    )
    return { counts, transitions }
  }
}
