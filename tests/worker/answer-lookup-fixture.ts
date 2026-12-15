export const date = '2026-10-17'

export async function seedVocabulary(db: D1Database) {
  await db.batch([
    db.prepare(`WITH RECURSIVE ids(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM ids WHERE n<5000)
      INSERT INTO words(id,text,text_norm,created_at)
      SELECT n,'word'||n,'word'||n,? FROM ids`).bind(date),
    db.prepare(`INSERT INTO meanings(id,word_id,position,description,created_at,stage,level)
      SELECT id,id,1,'meaning of '||text,?,'learning',1 FROM words`).bind(date),
    db.prepare(`INSERT INTO daily_plans(local_date,position,meaning_id,kind,mode)
      SELECT ?,id,id,'learning',CASE WHEN id<=11 THEN 'choose' ELSE 'write' END
      FROM meanings WHERE id<=33`).bind(date),
  ])
}

/** Count only reads through WordRepository. Use all() for first() to retain D1 metadata. */
export function measureWords(db: D1Database) {
  let rows = 0
  function record<T>(result: D1Result<T>) {
    rows += result.meta.rows_read
    return result
  }
  const measured = {
    prepare(sql: string) {
      const stmt = db.prepare(sql)
      // listAll batches the original unbound statements.
      const bind = stmt.bind.bind(stmt)
      stmt.bind = (...args: unknown[]) => {
        const bound = bind(...args)
        const all = bound.all.bind(bound)
        bound.all = async <T>() => record(await all<T>())
        bound.first = async <T>(column?: string) => {
          const row = (await bound.all<Record<string, unknown>>()).results[0]
          return ((column ? row?.[column] : row) ?? null) as T | null
        }
        return bound
      }
      return stmt
    },
    async batch<T>(statements: D1PreparedStatement[]) {
      return (await db.batch<T>(statements)).map(record)
    },
  } as D1Database
  return { db: measured, rows: () => rows }
}
