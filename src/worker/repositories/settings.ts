import type { Settings } from '../../shared/types'

export class SettingsRepository {
  constructor(private readonly db: D1Database) {}

  async get(): Promise<Settings> {
    const row = await this.db
      .prepare('SELECT daily_learning, queue_size FROM settings WHERE id = 1')
      .first<{ daily_learning: number; queue_size: number }>()
    if (!row) throw new Error('settings row is missing')
    return { dailyLearning: row.daily_learning, queueSize: row.queue_size }
  }

  updateStmt(s: Settings): D1PreparedStatement {
    return this.db
      .prepare('UPDATE settings SET daily_learning = ?, queue_size = ? WHERE id = 1')
      .bind(s.dailyLearning, s.queueSize)
  }
}
