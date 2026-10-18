import type { Env } from '../env'
import { AnswerRepository } from '../repositories/answers'
import { MeaningRepository } from '../repositories/meanings'
import { PlanRepository } from '../repositories/plans'
import { SettingsRepository } from '../repositories/settings'
import { WordRepository } from '../repositories/words'
import { SessionService } from './session'
import { SettingsService } from './settings'
import { WordService } from './words'

export function servicesFor(env: Env, now: () => string) {
  const words = new WordRepository(env.DB)
  const meanings = new MeaningRepository(env.DB)
  const plans = new PlanRepository(env.DB)
  const answers = new AnswerRepository(env.DB)
  const settings = new SettingsService({ db: env.DB, settings: new SettingsRepository(env.DB) })
  return {
    words: new WordService({ db: env.DB, words, meanings, plans, now }),
    session: new SessionService({ db: env.DB, words, meanings, plans, answers, settings, now }),
    settings,
  }
}
