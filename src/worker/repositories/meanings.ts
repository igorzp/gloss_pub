import type { MeaningInput } from '../../shared/api'
import type { Meaning } from '../../shared/types'
import { rowToMeaning, serializeAlsoAccept, serializeExamples, type MeaningRow } from './mappers'

const INSERT_COLUMNS =
  'word_id, position, part_of_speech, description, examples, also_accept, created_at'
const NEXT_POSITION =
  'COALESCE((SELECT MAX(position) FROM meanings WHERE word_id = w.id), 0) + 1'

export class MeaningRepository {
  constructor(private readonly db: D1Database) {}

  async findById(id: number): Promise<Meaning | null> {
    const row = await this.db.prepare('SELECT * FROM meanings WHERE id = ?').bind(id).first<MeaningRow>()
    return row ? rowToMeaning(row) : null
  }

  /** Resolves the word by text_norm, so one batch can insert a word and its meanings. */
  insertForWordNormStmt(wordNorm: string, input: MeaningInput, createdAt: string): D1PreparedStatement {
    return this.db
      .prepare(
        `INSERT INTO meanings (${INSERT_COLUMNS})
         SELECT w.id, ${NEXT_POSITION}, ?, ?, ?, ?, ? FROM words w WHERE w.text_norm = ?`,
      )
      .bind(
        input.partOfSpeech,
        input.description,
        serializeExamples(input.examples),
        serializeAlsoAccept(input.alsoAccept),
        createdAt,
        wordNorm,
      )
  }

  insertForWordIdStmt(wordId: number, input: MeaningInput, createdAt: string): D1PreparedStatement {
    return this.db
      .prepare(
        `INSERT INTO meanings (${INSERT_COLUMNS})
         SELECT w.id, ${NEXT_POSITION}, ?, ?, ?, ?, ? FROM words w WHERE w.id = ?`,
      )
      .bind(
        input.partOfSpeech,
        input.description,
        serializeExamples(input.examples),
        serializeAlsoAccept(input.alsoAccept),
        createdAt,
        wordId,
      )
  }

  /** Text fields only; progress columns are never touched. */
  updateTextStmt(id: number, input: MeaningInput): D1PreparedStatement {
    return this.db
      .prepare(
        'UPDATE meanings SET part_of_speech = ?, description = ?, examples = ?, also_accept = ? WHERE id = ?',
      )
      .bind(
        input.partOfSpeech,
        input.description,
        serializeExamples(input.examples),
        serializeAlsoAccept(input.alsoAccept),
        id,
      )
  }

  deleteStmt(id: number): D1PreparedStatement {
    return this.db.prepare('DELETE FROM meanings WHERE id = ?').bind(id)
  }

  /** Sets positions to 1..n in the current order. */
  renumberStmt(wordId: number): D1PreparedStatement {
    return this.db
      .prepare(
        `UPDATE meanings SET position = (
           SELECT COUNT(*) FROM meanings m2 WHERE m2.word_id = meanings.word_id AND m2.position <= meanings.position
         ) WHERE word_id = ?`,
      )
      .bind(wordId)
  }

  setLearnNextStmt(id: number, at: string): D1PreparedStatement {
    return this.db.prepare('UPDATE meanings SET learn_next_at = ? WHERE id = ?').bind(at, id)
  }
}
