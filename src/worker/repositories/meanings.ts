import type { MeaningInput } from '../../shared/api'
import type { LocalDate, Meaning, Progress } from '../../shared/types'
import { progressToColumns, rowToMeaning, serializeAlsoAccept, serializeExamples, type MeaningRow } from './mappers'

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

  /**
   * Inserts meanings for new words in one statement, resolving each word by text_norm.
   * Positions are 1..n per word in the given order, so the words must have no meanings yet.
   */
  insertForNewWordsStmt(items: Array<{ wordNorm: string; meanings: MeaningInput[] }>, createdAt: string): D1PreparedStatement {
    const rows = items.flatMap(({ wordNorm, meanings }) =>
      meanings.map((m, i) => ({
        norm: wordNorm,
        position: i + 1,
        pos: m.partOfSpeech,
        description: m.description,
        examples: serializeExamples(m.examples),
        alsoAccept: serializeAlsoAccept(m.alsoAccept),
      })),
    )
    return this.db
      .prepare(
        `INSERT INTO meanings (${INSERT_COLUMNS})
         SELECT w.id, json_extract(j.value, '$.position'), json_extract(j.value, '$.pos'),
                json_extract(j.value, '$.description'), json_extract(j.value, '$.examples'),
                json_extract(j.value, '$.alsoAccept'), ?
         FROM json_each(?) j JOIN words w ON w.text_norm = json_extract(j.value, '$.norm')`,
      )
      .bind(createdAt, JSON.stringify(rows))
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

  /** Writes the 13 progress columns and nothing else. */
  updateProgressStmt(id: number, p: Progress): D1PreparedStatement {
    const c = progressToColumns(p)
    return this.db
      .prepare(
        `UPDATE meanings SET stage = ?, level = ?, level_correct = ?, review_step = ?, due_date = ?,
           last_counted_date = ?, learn_next_at = ?, entered_learning_date = ?, last_asked_date = ?,
           first_studied_date = ?, graduated_date = ?, correct_count = ?, wrong_count = ? WHERE id = ?`,
      )
      .bind(
        c.stage, c.level, c.level_correct, c.review_step, c.due_date, c.last_counted_date, c.learn_next_at,
        c.entered_learning_date, c.last_asked_date, c.first_studied_date, c.graduated_date,
        c.correct_count, c.wrong_count, id,
      )
  }

  /** New → Learning L1 entered `today`, out of Learn next (as promoteToLearning); a no-op unless the meaning is still new. */
  promoteStmt(id: number, today: LocalDate): D1PreparedStatement {
    return this.db
      .prepare(
        `UPDATE meanings SET stage = 'learning', level = 1, level_correct = 0, entered_learning_date = ?,
           learn_next_at = NULL WHERE id = ? AND stage = 'new'`,
      )
      .bind(today, id)
  }

  setLastAskedStmt(id: number, date: LocalDate): D1PreparedStatement {
    return this.db.prepare('UPDATE meanings SET last_asked_date = ? WHERE id = ?').bind(date, id)
  }

  setLearnNextStmt(id: number, at: string): D1PreparedStatement {
    return this.db.prepare('UPDATE meanings SET learn_next_at = ? WHERE id = ?').bind(at, id)
  }
}
