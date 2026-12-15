import type { PromptKind } from '../../shared/rules/prompt'
import type { TodayItem } from '../../shared/api'
import type { PlanItemKind } from '../../shared/rules/plan'
import type { CardMode, LocalDate } from '../../shared/types'

interface PlanRow {
  position: number
  meaning_id: number
  word_id: number
  kind: string
  mode: string
  answered_at: string | null
  previous_prompt_kind?: PromptKind | null
}

const ITEM_COLUMNS = 'p.position, p.meaning_id, m.word_id, p.kind, p.mode, p.answered_at'
const ITEM_TABLES = 'daily_plans p JOIN meanings m ON m.id = p.meaning_id'

function rowToItem(r: PlanRow): TodayItem {
  return {
    position: r.position,
    meaningId: r.meaning_id,
    wordId: r.word_id,
    kind: r.kind as PlanItemKind,
    mode: r.mode as CardMode,
    answered: r.answered_at !== null,
  }
}

export class PlanRepository {
  constructor(private readonly db: D1Database) {}

  async findByDate(date: LocalDate): Promise<TodayItem[] | null> {
    const { results } = await this.db
      .prepare(
        `SELECT ${ITEM_COLUMNS},
           (SELECT a.prompt_kind FROM answers a
            WHERE a.meaning_id = p.meaning_id AND a.local_date < p.local_date
            ORDER BY a.local_date DESC LIMIT 1) AS previous_prompt_kind
         FROM ${ITEM_TABLES} WHERE p.local_date = ? ORDER BY p.position`,
      )
      .bind(date)
      .all<PlanRow>()
    return results.length === 0 ? null : results.map(r => ({ ...rowToItem(r), previousPromptKind: r.previous_prompt_kind ?? null }))
  }

  async findItem(date: LocalDate, meaningId: number): Promise<(TodayItem & { answeredAt: string | null }) | null> {
    const row = await this.db
      .prepare(`SELECT ${ITEM_COLUMNS} FROM ${ITEM_TABLES} WHERE p.local_date = ? AND p.meaning_id = ?`)
      .bind(date, meaningId)
      .first<PlanRow>()
    return row ? { ...rowToItem(row), answeredAt: row.answered_at } : null
  }

  insertItemStmts(
    date: LocalDate,
    items: Array<{ meaningId: number; kind: PlanItemKind; mode: CardMode }>,
  ): D1PreparedStatement[] {
    return items.map((it, i) =>
      this.db
        .prepare('INSERT INTO daily_plans (local_date, position, meaning_id, kind, mode) VALUES (?, ?, ?, ?, ?)')
        .bind(date, i + 1, it.meaningId, it.kind, it.mode),
    )
  }

  /** Marks the item answered only once; an already-answered row keeps its time. */
  markAnsweredStmt(date: LocalDate, meaningId: number, at: string): D1PreparedStatement {
    return this.db
      .prepare('UPDATE daily_plans SET answered_at = ? WHERE local_date = ? AND meaning_id = ? AND answered_at IS NULL')
      .bind(at, date, meaningId)
  }

  /** Completes the date only if it has an answered row and no unanswered ones. */
  completeIfDoneStmt(date: LocalDate, at: string): D1PreparedStatement {
    return this.db
      .prepare(
        `INSERT OR IGNORE INTO daily_completions (local_date, completed_at)
         SELECT ?, ?
         WHERE EXISTS (SELECT 1 FROM daily_plans WHERE local_date = ? AND answered_at IS NOT NULL)
           AND NOT EXISTS (SELECT 1 FROM daily_plans WHERE local_date = ? AND answered_at IS NULL)`,
      )
      .bind(date, at, date, date)
  }

  completeStmt(date: LocalDate, at: string): D1PreparedStatement {
    return this.db
      .prepare('INSERT OR IGNORE INTO daily_completions (local_date, completed_at) VALUES (?, ?)')
      .bind(date, at)
  }

  async isCompleted(date: LocalDate): Promise<boolean> {
    const row = await this.db.prepare('SELECT 1 AS x FROM daily_completions WHERE local_date = ?').bind(date).first()
    return row !== null
  }

  async completionDates(): Promise<LocalDate[]> {
    const { results } = await this.db
      .prepare('SELECT local_date FROM daily_completions ORDER BY local_date')
      .all<{ local_date: string }>()
    return results.map((r) => r.local_date)
  }
}
