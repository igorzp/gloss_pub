import type { Word } from '../../shared/types'
import { rowToMeaning, rowToWord, type MeaningRow, type WordRow } from './mappers'

export class WordRepository {
  constructor(private readonly db: D1Database) {}

  async listAll(): Promise<Word[]> {
    const [wordRows, meaningRows] = await this.db.batch<WordRow | MeaningRow>([
      this.db.prepare('SELECT * FROM words ORDER BY text_norm'),
      this.db.prepare('SELECT * FROM meanings ORDER BY word_id, position'),
    ])
    const byWord = new Map<number, ReturnType<typeof rowToMeaning>[]>()
    for (const row of meaningRows!.results as MeaningRow[]) {
      const list = byWord.get(row.word_id) ?? []
      list.push(rowToMeaning(row))
      byWord.set(row.word_id, list)
    }
    return (wordRows!.results as WordRow[]).map((w) => rowToWord(w, byWord.get(w.id) ?? []))
  }

  findById(id: number): Promise<Word | null> {
    return this.findOne('SELECT * FROM words WHERE id = ?', id)
  }

  findByNorm(norm: string): Promise<Word | null> {
    return this.findOne('SELECT * FROM words WHERE text_norm = ?', norm)
  }

  /** One query for many words: maps each normalised text that exists to its word id. */
  async findIdsByNorms(norms: string[]): Promise<Map<string, number>> {
    const { results } = await this.db
      .prepare('SELECT id, text_norm FROM words WHERE text_norm IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify(norms))
      .all<Pick<WordRow, 'id' | 'text_norm'>>()
    return new Map(results.map((r) => [r.text_norm, r.id]))
  }

  insertStmt(text: string, norm: string, createdAt: string): D1PreparedStatement {
    return this.db
      .prepare('INSERT INTO words (text, text_norm, created_at) VALUES (?, ?, ?)')
      .bind(text, norm, createdAt)
  }

  updateTextStmt(id: number, text: string, norm: string): D1PreparedStatement {
    return this.db.prepare('UPDATE words SET text = ?, text_norm = ? WHERE id = ?').bind(text, norm, id)
  }

  deleteStmt(id: number): D1PreparedStatement {
    return this.db.prepare('DELETE FROM words WHERE id = ?').bind(id)
  }

  /** Deletes the word only if it has no meanings left; decided inside the batch. */
  deleteIfEmptyStmt(id: number): D1PreparedStatement {
    return this.db
      .prepare('DELETE FROM words WHERE id = ? AND NOT EXISTS (SELECT 1 FROM meanings WHERE word_id = ?)')
      .bind(id, id)
  }

  private async findOne(sql: string, param: number | string): Promise<Word | null> {
    const row = await this.db.prepare(sql).bind(param).first<WordRow>()
    if (!row) return null
    const { results } = await this.db
      .prepare('SELECT * FROM meanings WHERE word_id = ? ORDER BY position')
      .bind(row.id)
      .all<MeaningRow>()
    return rowToWord(row, results.map(rowToMeaning))
  }
}
