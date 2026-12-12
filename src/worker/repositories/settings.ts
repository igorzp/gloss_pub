import type { Settings } from '../../shared/types'

interface SettingsRow { daily_learning: number; queue_size: number; shuffle_session: number; vary_prompt: number }

export class SettingsRepository {
  constructor(private readonly db: D1Database) {}

  async get(): Promise<Settings> {
    const row = await this.db
      .prepare('SELECT daily_learning, queue_size, shuffle_session, vary_prompt FROM settings WHERE id = 1')
      .first<SettingsRow>()
    if (!row) throw new Error('settings row is missing')
    return {
      dailyLearning: row.daily_learning,
      queueSize: row.queue_size,
      shuffleSession: row.shuffle_session !== 0,
      varyPrompt: row.vary_prompt !== 0,
    }
  }

  updateStmt(s: Settings): D1PreparedStatement {
    return this.db
      .prepare('UPDATE settings SET daily_learning = ?, queue_size = ?, shuffle_session = ?, vary_prompt = ? WHERE id = 1')
      .bind(s.dailyLearning, s.queueSize, s.shuffleSession ? 1 : 0, s.varyPrompt ? 1 : 0)
  }
}
