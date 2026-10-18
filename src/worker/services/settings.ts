import type { Settings } from '../../shared/types'
import type { SettingsRepository } from '../repositories/settings'

export class SettingsService {
  constructor(private readonly deps: { db: D1Database; settings: SettingsRepository }) {}

  get(): Promise<Settings> {
    return this.deps.settings.get()
  }

  async update(s: Settings): Promise<Settings> {
    await this.deps.db.batch([this.deps.settings.updateStmt(s)])
    return this.get()
  }
}
