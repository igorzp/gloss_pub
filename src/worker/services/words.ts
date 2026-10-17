import type { DeleteMeaningResponse, DeleteWordResponse, MeaningInput, WordInput } from '../../shared/api'
import { normalizeAnswer } from '../../shared/rules/normalize'
import type { LocalDate, Word } from '../../shared/types'
import type { MeaningRepository } from '../repositories/meanings'
import type { PlanRepository } from '../repositories/plans'
import type { WordRepository } from '../repositories/words'

export type ServiceError =
  | { error: 'not_found' }
  | { error: 'not_new' }
  | { error: 'duplicate_word'; word: Word }
  | { error: 'not_in_plan' }
  | { error: 'already_answered' }
  | { error: 'another_word'; wordId: number }
  | { error: 'bad_date' }
  | { error: 'bad_mode' }
export type Result<T> = { ok: true; value: T } | ({ ok: false } & ServiceError)

const ok = <T>(value: T): Result<T> => ({ ok: true, value })
const notFound = { ok: false, error: 'not_found' } as const

export class WordService {
  private readonly db: D1Database
  private readonly words: WordRepository
  private readonly meanings: MeaningRepository
  private readonly plans: PlanRepository
  private readonly now: () => string

  constructor(deps: {
    db: D1Database
    words: WordRepository
    meanings: MeaningRepository
    plans: PlanRepository
    now: () => string
  }) {
    this.db = deps.db
    this.words = deps.words
    this.meanings = deps.meanings
    this.plans = deps.plans
    this.now = deps.now
  }

  list(): Promise<Word[]> {
    return this.words.listAll()
  }

  async create(input: WordInput): Promise<Result<Word>> {
    const norm = normalizeAnswer(input.text)
    const existing = await this.words.findByNorm(norm)
    if (existing) return { ok: false, error: 'duplicate_word', word: existing }
    const at = this.now()
    try {
      await this.db.batch([
        this.words.insertStmt(input.text, norm, at),
        ...input.meanings.map((m) => this.meanings.insertForWordNormStmt(norm, m, at)),
      ])
    } catch (e) {
      const dup = await this.duplicateAfterConflict(e, norm)
      if (dup) return dup
      throw e
    }
    return this.found(await this.words.findByNorm(norm))
  }

  async rename(id: number, text: string): Promise<Result<Word>> {
    if (!(await this.words.findById(id))) return notFound
    const norm = normalizeAnswer(text)
    const other = await this.words.findByNorm(norm)
    if (other && other.id !== id) return { ok: false, error: 'duplicate_word', word: other }
    try {
      await this.db.batch([this.words.updateTextStmt(id, text, norm)])
    } catch (e) {
      const dup = await this.duplicateAfterConflict(e, norm)
      if (dup) return dup
      throw e
    }
    return this.found(await this.words.findById(id))
  }

  async addMeanings(wordId: number, inputs: MeaningInput[]): Promise<Result<Word>> {
    if (!(await this.words.findById(wordId))) return notFound
    const at = this.now()
    await this.db.batch(inputs.map((m) => this.meanings.insertForWordIdStmt(wordId, m, at)))
    return this.found(await this.words.findById(wordId))
  }

  async updateMeaning(id: number, input: MeaningInput): Promise<Result<Word>> {
    const meaning = await this.meanings.findById(id)
    if (!meaning) return notFound
    await this.db.batch([this.meanings.updateTextStmt(id, input)])
    return this.found(await this.words.findById(meaning.wordId))
  }

  /** Deleting the last unanswered item of `localDate`'s plan completes that day. */
  async deleteMeaning(id: number, localDate: LocalDate): Promise<Result<DeleteMeaningResponse>> {
    const meaning = await this.meanings.findById(id)
    if (!meaning) return notFound
    const wordId = meaning.wordId
    await this.db.batch([
      this.meanings.deleteStmt(id),
      this.words.deleteIfEmptyStmt(wordId),
      this.meanings.renumberStmt(wordId),
      this.plans.completeIfDoneStmt(localDate, this.now()),
    ])
    const word = await this.words.findById(wordId)
    return ok(word ? { word, deletedWordId: null } : { word: null, deletedWordId: wordId })
  }

  async deleteWord(id: number, localDate: LocalDate): Promise<Result<DeleteWordResponse>> {
    if (!(await this.words.findById(id))) return notFound
    await this.db.batch([this.words.deleteStmt(id), this.plans.completeIfDoneStmt(localDate, this.now())])
    return ok({ deletedWordId: id })
  }

  async learnNext(meaningId: number): Promise<Result<Word>> {
    const meaning = await this.meanings.findById(meaningId)
    if (!meaning) return notFound
    if (meaning.progress.stage !== 'new') return { ok: false, error: 'not_new' }
    await this.db.batch([this.meanings.setLearnNextStmt(meaningId, this.now())])
    return this.found(await this.words.findById(meaning.wordId))
  }

  private found(word: Word | null): Result<Word> {
    return word ? ok(word) : notFound
  }

  /** A unique-constraint race on text_norm surfaces as a D1 error; map it to duplicate_word. */
  private async duplicateAfterConflict(e: unknown, norm: string): Promise<Result<never> | null> {
    if (!/UNIQUE/i.test(String(e instanceof Error ? `${e.message} ${e.cause ?? ''}` : e))) return null
    const word = await this.words.findByNorm(norm)
    return word ? { ok: false, error: 'duplicate_word', word } : null
  }
}
