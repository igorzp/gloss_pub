import type { BatchAddResponse, CheckWordResult, DeleteMeaningResponse, DeleteWordResponse, MeaningInput, WordInput } from '../../shared/api'
import { addDays } from '../../shared/rules/dates'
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

function isUniqueViolation(e: unknown): boolean {
  return /UNIQUE/i.test(String(e instanceof Error ? `${e.message} ${e.cause ?? ''}` : e))
}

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

  /** Which of these words are already in the list, matched like the duplicate check. */
  async check(texts: string[]): Promise<CheckWordResult[]> {
    const norms = texts.map((t) => normalizeAnswer(t))
    const ids = await this.words.findIdsByNorms([...new Set(norms)])
    return texts.map((text, i) => {
      const wordId = ids.get(norms[i]!) ?? null
      return { text, known: wordId !== null, wordId }
    })
  }

  /**
   * Adds many words in one atomic batch of two statements, whatever the size. Words already in the list, and repeats within the
   * request (first one wins), are skipped and reported. A concurrent add that trips the
   * unique constraint makes it re-check and retry once.
   */
  async addMany(inputs: WordInput[]): Promise<BatchAddResponse> {
    const seen = new Set<string>()
    const entries = inputs.map((input) => {
      const norm = normalizeAnswer(input.text)
      const repeat = seen.has(norm)
      seen.add(norm)
      return { input, norm, repeat }
    })

    for (let attempt = 1; ; attempt++) {
      const existing = await this.words.findIdsByNorms([...seen])
      const toAdd = entries.filter((e) => !e.repeat && !existing.has(e.norm))
      const skipped = entries
        .filter((e) => e.repeat || existing.has(e.norm))
        .map((e) => ({ text: e.input.text, existingWordId: e.repeat ? null : existing.get(e.norm)! }))
      if (toAdd.length === 0) return { added: [], skipped }
      const at = this.now()
      try {
        await this.db.batch([
          this.words.insertManyStmt(toAdd.map((e) => ({ text: e.input.text, norm: e.norm })), at),
          this.meanings.insertForNewWordsStmt(toAdd.map((e) => ({ wordNorm: e.norm, meanings: e.input.meanings })), at),
        ])
      } catch (e) {
        if (attempt === 1 && isUniqueViolation(e)) continue
        throw e
      }
      const byNorm = await this.words.findByNorms(toAdd.map((e) => e.norm))
      const added = toAdd.map((e) => byNorm.get(e.norm)).filter((w): w is Word => w !== undefined)
      return { added, skipped }
    }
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

  /** Deleting the last unanswered item of today's (or yesterday's, past midnight) plan completes that day. */
  async deleteMeaning(id: number, localDate: LocalDate): Promise<Result<DeleteMeaningResponse>> {
    const meaning = await this.meanings.findById(id)
    if (!meaning) return notFound
    const wordId = meaning.wordId
    await this.db.batch([
      this.meanings.deleteStmt(id),
      this.words.deleteIfEmptyStmt(wordId),
      this.meanings.renumberStmt(wordId),
      ...this.completeIfDoneStmts(localDate),
    ])
    const word = await this.words.findById(wordId)
    return ok(word ? { word, deletedWordId: null } : { word: null, deletedWordId: wordId })
  }

  async deleteWord(id: number, localDate: LocalDate): Promise<Result<DeleteWordResponse>> {
    if (!(await this.words.findById(id))) return notFound
    await this.db.batch([this.words.deleteStmt(id), ...this.completeIfDoneStmts(localDate)])
    return ok({ deletedWordId: id })
  }

  async learnNext(meaningId: number): Promise<Result<Word>> {
    const meaning = await this.meanings.findById(meaningId)
    if (!meaning) return notFound
    if (meaning.progress.stage !== 'new') return { ok: false, error: 'not_new' }
    await this.db.batch([this.meanings.setLearnNextStmt(meaningId, this.now())])
    return this.found(await this.words.findById(meaning.wordId))
  }

  /** A delete may finish today's plan, or yesterday's when a session crossed midnight. */
  private completeIfDoneStmts(localDate: LocalDate): D1PreparedStatement[] {
    const at = this.now()
    return [this.plans.completeIfDoneStmt(localDate, at), this.plans.completeIfDoneStmt(addDays(localDate, -1), at)]
  }

  private found(word: Word | null): Result<Word> {
    return word ? ok(word) : notFound
  }

  /** A unique-constraint race on text_norm surfaces as a D1 error; map it to duplicate_word. */
  private async duplicateAfterConflict(e: unknown, norm: string): Promise<Result<never> | null> {
    if (!isUniqueViolation(e)) return null
    const word = await this.words.findByNorm(norm)
    return word ? { ok: false, error: 'duplicate_word', word } : null
  }
}
