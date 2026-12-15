import type { AnswerInput, AnswerResponse, SummaryResponse, TodayResponse } from '../../shared/api'
import { checkChoice, checkWritten, toAnswerResult } from '../../shared/rules/check'
import { addDays } from '../../shared/rules/dates'
import { buildDailyPlan } from '../../shared/rules/plan'
import { applyAnswer } from '../../shared/rules/progression'
import { computeStreak } from '../../shared/rules/streak'
import type { AnswerResult, LocalDate, Meaning } from '../../shared/types'
import type { AnswerRepository, StoredAnswer } from '../repositories/answers'
import type { MeaningRepository } from '../repositories/meanings'
import type { PlanRepository } from '../repositories/plans'
import type { WordRepository } from '../repositories/words'
import type { SettingsService } from './settings'
import type { Result } from './words'

const ok = <T>(value: T): Result<T> => ({ ok: true, value })

/** A pinned session date is accepted when it is today or yesterday (a session may cross midnight). */
function isSessionDate(localDate: LocalDate, date: string): date is LocalDate {
  return date === localDate || date === addDays(localDate, -1)
}

export class SessionService {
  private readonly db: D1Database
  private readonly words: WordRepository
  private readonly meanings: MeaningRepository
  private readonly plans: PlanRepository
  private readonly answers: AnswerRepository
  private readonly settings: SettingsService
  private readonly now: () => string

  constructor(deps: {
    db: D1Database
    words: WordRepository
    meanings: MeaningRepository
    plans: PlanRepository
    answers: AnswerRepository
    settings: SettingsService
    now: () => string
  }) {
    this.db = deps.db
    this.words = deps.words
    this.meanings = deps.meanings
    this.plans = deps.plans
    this.answers = deps.answers
    this.settings = deps.settings
    this.now = deps.now
  }

  /** Read-only: the stored plan (or null), a dry-run preview of Start, the streak and completion. */
  async today(date: LocalDate): Promise<TodayResponse> {
    const [words, settings, items, dates] = await Promise.all([
      this.words.listAll(),
      this.settings.get(),
      this.plans.findByDate(date),
      this.plans.completionDates(),
    ])
    const preview = buildDailyPlan(
      words.flatMap((w) => w.meanings),
      settings,
      date,
      Math.random,
    ).items
    const reviews = preview.filter((it) => it.kind === 'review').length
    return {
      date,
      items,
      preview: { reviews, learning: preview.length - reviews },
      streak: computeStreak(dates, date),
      completed: dates.includes(date),
    }
  }

  /** Builds and stores today's plan unless one exists (ARCH §6). An empty plan stores nothing and completes the day. */
  async start(date: LocalDate): Promise<TodayResponse> {
    if (await this.plans.findByDate(date)) return this.today(date)
    const [words, settings] = await Promise.all([this.words.listAll(), this.settings.get()])
    const all = words.flatMap((w) => w.meanings)
    const plan = buildDailyPlan(all, settings, date, Math.random)

    if (plan.items.length === 0) {
      await this.db.batch([this.plans.completeStmt(date, this.now())])
      return this.today(date)
    }

    // Targeted writes only: a full-row progress write here could undo an answer or edit made meanwhile.
    try {
      await this.db.batch([
        ...plan.promote.map((id) => this.meanings.promoteStmt(id, date)),
        ...plan.items.filter((it) => it.kind !== 'review').map((it) => this.meanings.setLastAskedStmt(it.meaningId, date)),
        ...this.plans.insertItemStmts(date, plan.items),
      ])
    } catch (e) {
      // A concurrent Start stored the plan first (primary-key conflict); the batch rolled back.
      if (await this.plans.findByDate(date)) return this.today(date)
      throw e
    }
    return this.today(date)
  }

  async answer(localDate: LocalDate, input: AnswerInput): Promise<Result<AnswerResponse>> {
    if (!isSessionDate(localDate, input.date)) return { ok: false, error: 'bad_date' }

    const stored = await this.answers.findById(input.id)
    if (stored) return this.replay(stored)

    const meaning = await this.meanings.findById(input.meaningId)
    if (!meaning) return { ok: false, error: 'not_found' }

    const item = await this.plans.findItem(input.date, input.meaningId)
    if (!item) return { ok: false, error: 'not_in_plan' }
    if (item.answered) return { ok: false, error: 'already_answered' }
    if (item.mode === 'write' && input.mode !== 'write') return { ok: false, error: 'bad_mode' }

    let result: AnswerResult
    let rawAnswer: string
    if (input.mode === 'write') {
      rawAnswer = input.rawAnswer ?? ''
      const target = await this.words.findById(meaning.wordId)
      const match = target && checkWritten(rawAnswer, meaning, [target])
      // Only an exact match is final. Another saved word takes precedence over a typo.
      const check = match?.kind === 'correct' ? match : checkWritten(rawAnswer, meaning, await this.words.listAll())
      if (check.kind === 'another-word') return { ok: false, error: 'another_word', wordId: check.wordId }
      result = toAnswerResult(check)!
    } else {
      const chosen = input.chosenWordId ?? 0
      result = checkChoice(chosen, meaning)
      rawAnswer = (await this.words.findTextById(chosen)) ?? ''
    }

    const applied = applyAnswer(meaning.progress, { result, usedHint: input.usedHint }, input.date)
    const at = this.now()
    try {
      await this.db.batch([
        this.answers.insertStmt({
          id: input.id,
          meaningId: input.meaningId,
          localDate: input.date,
          mode: input.mode,
          promptKind: input.promptKind,
          rawAnswer,
          result,
          usedHint: input.usedHint,
          counted: applied.counted,
          transition: applied.transition,
          createdAt: at,
        }),
        this.meanings.updateProgressStmt(input.meaningId, applied.progress),
        this.plans.markAnsweredStmt(input.date, input.meaningId, at),
        this.plans.completeIfDoneStmt(input.date, at),
      ])
    } catch (e) {
      // A concurrent request won the race; the batch rolled back. Same id: replay it.
      // Another id for the same item (unique on local_date, meaning_id): already answered.
      const raced = await this.answers.findById(input.id)
      if (raced) return this.replay(raced)
      const current = await this.plans.findItem(input.date, input.meaningId)
      if (current?.answered || (await this.answers.existsForItem(input.date, input.meaningId))) {
        return { ok: false, error: 'already_answered' }
      }
      throw e
    }

    const [after, planComplete] = await Promise.all([
      this.meanings.findById(input.meaningId),
      this.plans.isCompleted(input.date),
    ])
    if (!after) return { ok: false, error: 'not_found' }
    return ok({ result, counted: applied.counted, transition: applied.transition, meaning: after, planComplete })
  }

  /** The summary for the session's pinned `date` (today or yesterday); defaults to today. */
  async summary(localDate: LocalDate, date: string = localDate): Promise<Result<SummaryResponse>> {
    if (!isSessionDate(localDate, date)) return { ok: false, error: 'bad_date' }
    const [s, dates] = await Promise.all([this.answers.summaryForDate(date), this.plans.completionDates()])
    return ok({ date, ...s, streak: computeStreak(dates, date) })
  }

  /** The stored outcome of an already-recorded answer, with the current meaning; writes nothing. */
  private async replay(stored: StoredAnswer): Promise<Result<AnswerResponse>> {
    const [meaning, planComplete]: [Meaning | null, boolean] = await Promise.all([
      this.meanings.findById(stored.meaningId),
      this.plans.isCompleted(stored.localDate),
    ])
    if (!meaning) return { ok: false, error: 'not_found' }
    return ok({ result: stored.result, counted: stored.counted, transition: stored.transition, meaning, planComplete })
  }
}
