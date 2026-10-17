import type { Env } from '../env'
import { MeaningRepository } from '../repositories/meanings'
import { SettingsRepository } from '../repositories/settings'
import { WordRepository } from '../repositories/words'
import { WordService } from './words'

export function servicesFor(env: Env, now: () => string) {
  const words = new WordRepository(env.DB)
  const meanings = new MeaningRepository(env.DB)
  return {
    words: new WordService({ db: env.DB, words, meanings, now }),
    settings: new SettingsRepository(env.DB),
  }
}
