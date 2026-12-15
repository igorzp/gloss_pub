import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import SessionView from '../../src/app/views/SessionView.vue'
import ChooseCard from '../../src/app/components/cards/ChooseCard.vue'
import WriteCard from '../../src/app/components/cards/WriteCard.vue'
import { wordsState } from '../../src/app/store/words'
import { wordsApi } from '../../src/app/wordsApi'
import { ApiError } from '../../src/app/api'
import { chrome } from '../../src/app/chrome'
import { getSummary, getToday, postAnswer, startToday } from '../../src/app/sessionApi'
import type { AnswerResponse, SummaryResponse, TodayItem, TodayResponse } from '../../src/shared/api'
import type { AnswerResult } from '../../src/shared/types'
import { meaning, progress, word } from './fixtures'

vi.mock('../../src/app/sessionApi')
vi.mock('../../src/app/wordsApi')
enableAutoUnmount(afterEach)

const learning = progress({ stage: 'learning', level: 1 })
const texts = ['reluctant', 'eager', 'brave', 'table', 'run']
const words = texts.map((t, i) =>
  word(i + 1, t, [meaning({ id: (i + 1) * 10, wordId: i + 1, description: `meaning of ${t}`, progress: learning })]),
)
const m1 = words[0].meanings[0]

function today(items: TodayItem[] | null, over: Partial<TodayResponse> = {}): TodayResponse {
  return { date: '2026-10-17', items, preview: { reviews: 0, learning: 0 }, streak: 0, completed: false, ...over }
}
function item(position: number, over: Partial<TodayItem> = {}): TodayItem {
  return { position, meaningId: position * 10, wordId: position, kind: 'learning', mode: 'write', answered: false, ...over }
}
function answer(result: AnswerResult, over: Partial<AnswerResponse> = {}): AnswerResponse {
  return { result, counted: true, transition: null, meaning: m1, planComplete: false, ...over }
}
const summary: SummaryResponse = {
  date: '2026-10-17',
  counts: { correct: 1, hinted: 0, wrong: 0, almost: 0 },
  transitions: [{ meaningId: 10, wordText: 'reluctant', transition: 'graduated' }],
  streak: 3,
}

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div>today</div>' } },
      { path: '/session', component: SessionView },
    ],
  })
  await router.push('/session')
  await router.isReady()
  const w = mount(SessionView, { global: { plugins: [router] } })
  await flushPromises()
  return { w, router }
}

type W = ReturnType<typeof mount>
const button = (w: W, label: string) => w.findAll('button').find((b) => b.text() === label)
async function write(w: W, value: string) {
  await w.get('input[aria-label="Your answer"]').setValue(value)
  await w.get('form').trigger('submit')
  await flushPromises()
}
/** The study header's position text, e.g. "1 of 2". */
const position = (w: W) => w.get('.study-header .count').text()
const modeLabel = (w: W) => w.get('.study-header .label').text()
async function next(w: W) {
  await button(w, 'Next')!.trigger('click')
  await flushPromises()
}

let uuid = 0
beforeEach(() => {
  uuid = 0
  vi.spyOn(crypto, 'randomUUID').mockImplementation(() => `uuid-${++uuid}` as ReturnType<typeof crypto.randomUUID>)
  vi.mocked(getToday).mockReset()
  vi.mocked(startToday).mockReset()
  vi.mocked(postAnswer).mockReset()
  vi.mocked(getSummary).mockReset()
  vi.mocked(getSummary).mockResolvedValue(summary)
  vi.mocked(wordsApi.getBootstrap).mockReset()
  vi.mocked(wordsApi.getBootstrap).mockResolvedValue({ words, settings: { dailyLearning: 5, queueSize: 3, shuffleSession: false, varyPrompt: false } })
  wordsState.words = words
  wordsState.settings = { dailyLearning: 5, queueSize: 3, shuffleSession: false, varyPrompt: false }
  wordsState.status = 'ready'
  wordsState.error = null
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('SessionView', () => {
  it.each([true, false])('passes varyPrompt=%s from settings to the card', async (varyPrompt) => {
    const settings = { dailyLearning: 5, queueSize: 3, shuffleSession: false, varyPrompt }
    wordsState.settings = settings
    vi.mocked(wordsApi.getBootstrap).mockResolvedValue({ words, settings })
    vi.mocked(getToday).mockResolvedValue(today([item(1), item(2, { mode: 'choose' })]))
    vi.mocked(postAnswer).mockResolvedValue(answer('correct'))
    const { w } = await mountView()
    expect(w.findComponent(WriteCard).props('varyPrompt')).toBe(varyPrompt)
    await write(w, 'reluctant')
    await next(w)
    expect(w.findComponent(ChooseCard).props('varyPrompt')).toBe(varyPrompt)
  })

  it('shows a flashcard, then Choose, and posts the answer; Next waits for the server', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1, { kind: 'intro', mode: 'choose' })]))
    const d = deferred<AnswerResponse>()
    vi.mocked(postAnswer).mockReturnValue(d.promise)
    const { w } = await mountView()
    expect(position(w)).toBe('1 of 2')
    await button(w, 'Show word')!.trigger('click')
    await button(w, 'Knew it')!.trigger('click')
    await flushPromises()
    expect(position(w)).toBe('2 of 2')
    const option = w.findAll('button.option').find((b) => b.text() === 'reluctant')!
    await option.trigger('click')
    await flushPromises()
    expect(postAnswer).toHaveBeenCalledTimes(1)
    expect(postAnswer).toHaveBeenCalledWith({
      id: 'uuid-1', date: '2026-10-17', meaningId: 10, mode: 'choose', chosenWordId: 1, usedHint: false, promptKind: 'description',
    })
    expect(w.text()).toContain('✅ Correct')
    expect(button(w, 'Next')!.attributes('disabled')).toBeDefined()
    d.resolve(answer('correct'))
    await flushPromises()
    expect(button(w, 'Next')!.attributes('disabled')).toBeUndefined()
  })

  it('starts the plan when there is none yet', async () => {
    vi.mocked(getToday).mockResolvedValue(today(null))
    vi.mocked(startToday).mockResolvedValue(today([item(1)]))
    const { w } = await mountView()
    expect(startToday).toHaveBeenCalledTimes(1)
    expect(position(w)).toBe('1 of 1')
    expect(w.find('input[aria-label="Your answer"]').exists()).toBe(true)
  })

  it('shows the typo until the final grade changes to correct', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    const d = deferred<AnswerResponse>()
    vi.mocked(postAnswer).mockReturnValue(d.promise)
    const { w } = await mountView()
    await write(w, 'reluctent')
    expect(w.get('.back').text()).toContain('Your answer was “reluctent”')
    d.resolve(answer('correct'))
    await flushPromises()
    expect(w.get('.back').text()).not.toContain('Your answer')
  })

  it('re-queues a wrong graded answer as practice that is not posted', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    vi.mocked(postAnswer).mockResolvedValue(answer('wrong'))
    const { w } = await mountView()
    await write(w, 'zzzz')
    expect(w.text()).toContain('The answer is "reluctant"')
    expect(position(w)).toBe('1 of 2')
    await next(w)
    expect(position(w)).toBe('2 of 2')
    expect(modeLabel(w)).toBe('Write · practice')
    expect(w.find('.back').exists()).toBe(false)
    await w.get('.check-btn').trigger('click')
    expect(w.get('.back').text()).toContain('meaning of reluctant')
    expect(w.get('.back').text()).not.toContain('Your answer')
    expect(w.text()).toContain('The answer is "reluctant"')
    expect(postAnswer).toHaveBeenCalledTimes(1)
    await next(w)
    expect(getSummary).toHaveBeenCalledTimes(1)
  })

  it('offers Retry on a network error and reuses the same id', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    vi.mocked(postAnswer).mockRejectedValueOnce(new ApiError('network')).mockResolvedValueOnce(answer('correct'))
    const { w } = await mountView()
    await write(w, 'reluctant')
    expect(w.text()).toContain("Couldn't save — check your connection")
    expect(w.get('.card-actions').findAll('button').map((b) => b.text())).toEqual(['Retry'])
    await button(w, 'Retry')!.trigger('click')
    await flushPromises()
    expect(postAnswer).toHaveBeenCalledTimes(2)
    expect(vi.mocked(postAnswer).mock.calls[0][0]).toStrictEqual({
      id: 'uuid-1', date: '2026-10-17', meaningId: 10, mode: 'write', rawAnswer: 'reluctant', usedHint: false, promptKind: 'description',
    })
    expect(vi.mocked(postAnswer).mock.calls[1][0]).toEqual(vi.mocked(postAnswer).mock.calls[0][0])
    expect(button(w, 'Retry')).toBeUndefined()
    expect(button(w, 'Next')!.attributes('disabled')).toBeUndefined()
  })

  it('shows the Almost copy when the server says almost and the client said correct', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    vi.mocked(postAnswer).mockResolvedValue(answer('almost'))
    const { w } = await mountView()
    await write(w, 'reluctant')
    expect(w.text()).toContain('Almost — it\'s spelled "reluctant"')
    expect(w.get('.back').text()).toContain('Your answer was “reluctant”')
    expect(w.text()).not.toContain('✅ Correct')
  })

  it('skips to the next card on a 404', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1), item(2)]))
    vi.mocked(postAnswer).mockRejectedValueOnce(new ApiError('http', 404, { error: 'not_found' }))
    const { w } = await mountView()
    await write(w, 'reluctant')
    expect(position(w)).toBe('2 of 2')
    expect(w.text()).toContain('meaning of eager')
  })

  it('ends with the summary from getSummary, and Done goes home', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    vi.mocked(postAnswer).mockResolvedValue(answer('correct', { transition: 'graduated', planComplete: true }))
    const { w, router } = await mountView()
    await write(w, 'reluctant')
    await next(w)
    expect(getSummary).toHaveBeenCalledTimes(1)
    expect(w.text()).toContain('✅ 1 correct · ❌ 0 wrong')
    expect(w.text()).not.toContain('almost')
    expect(w.text()).toContain('reluctant graduated to Review')
    expect(w.text()).toContain('🔥 3-day streak')
    await button(w, 'Done')!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('resumes at the first unanswered item', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1, { answered: true }), item(2)]))
    const { w } = await mountView()
    expect(position(w)).toBe('1 of 1')
    expect(w.text()).toContain('meaning of eager')
    expect(w.text()).not.toContain('meaning of reluctant')
  })
})

describe('SessionView edge cases', () => {
  it('moves on when the server says the card was already answered', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1), item(2)]))
    vi.mocked(postAnswer).mockRejectedValueOnce(new ApiError('http', 409, { error: 'already_answered' }))
    const { w } = await mountView()
    await write(w, 'reluctant')
    expect(position(w)).toBe('2 of 2')
  })

  it('shows the summary for an empty session', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1, { answered: true })]))
    const { w } = await mountView()
    expect(getSummary).toHaveBeenCalledTimes(1)
    expect(w.text()).toContain('✅ 1 correct · ❌ 0 wrong')
  })
})

describe('SessionView fix round 1', () => {
  it('rotates on resume and keeps the same example through retries', async () => {
    const settings = { ...wordsState.settings!, varyPrompt: true }
    const updated = [{ ...words[0], meanings: [{ ...m1, examples: ['A reluctant smile.', 'She was reluctant.'] }] }, ...words.slice(1)]
    wordsState.words = updated
    wordsState.settings = settings
    vi.mocked(wordsApi.getBootstrap).mockResolvedValue({ words: updated, settings })
    vi.mocked(getToday).mockResolvedValue(today([item(1, { previousPromptKind: 'description' }), item(2)]))
    vi.mocked(postAnswer)
      .mockRejectedValueOnce(new ApiError('http', 409, { error: 'another_word', wordId: 2 }))
      .mockRejectedValueOnce(new ApiError('network'))
      .mockResolvedValueOnce(answer('correct'))
    const rng = vi.spyOn(Math, 'random').mockReturnValue(0)
    const { w } = await mountView()
    expect(w.get('.example-prompt').text()).toBe('A ______ smile.')
    rng.mockReturnValue(0.99)
    await w.get('.hint-btn').trigger('click')
    await write(w, 'unknown')
    expect(w.get('.hint-word').text()).toContain('Starts with')
    expect(w.get('.example-prompt').text()).toBe('A ______ smile.')
    await write(w, 'reluctant')
    await button(w, 'Retry')!.trigger('click')
    await flushPromises()
    const inputs = vi.mocked(postAnswer).mock.calls.map(([input]) => input)
    expect(inputs.map(i => [i.id, i.promptKind])).toEqual(Array(3).fill(['uuid-1', 'example']))
    expect(inputs[1].usedHint).toBe(true)
    expect(inputs[2]).toEqual(inputs[1])
    await next(w)
    expect(w.get('.description').text()).toBe('meaning of eager')
  })

  it('rotates a Choose prompt and posts the displayed kind', async () => {
    wordsState.settings!.varyPrompt = true
    wordsState.words = [{ ...words[0], meanings: [{ ...m1, description: 'unwilling [неохочий]' }] }, ...words.slice(1)]
    vi.spyOn(Math, 'random').mockReturnValue(0)
    vi.mocked(getToday).mockResolvedValue(today([item(1, { mode: 'choose', previousPromptKind: 'description' })]))
    vi.mocked(postAnswer).mockResolvedValue(answer('correct'))
    const { w } = await mountView()
    expect(w.get('.translation-prompt').text()).toBe('неохочий')
    await button(w, 'reluctant')!.trigger('click')
    expect(postAnswer).toHaveBeenCalledWith({
      id: 'uuid-1', date: '2026-10-17', meaningId: 10, mode: 'choose', chosenWordId: 1, usedHint: false, promptKind: 'translation',
    })
  })

  it('lets the user answer again after a server another_word, reusing the id', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1), item(2)]))
    vi.mocked(postAnswer)
      .mockRejectedValueOnce(new ApiError('http', 409, { error: 'another_word', wordId: 2 }))
      .mockResolvedValueOnce(answer('correct'))
    const { w } = await mountView()
    await write(w, 'reluctant')
    expect(w.text()).toContain("That's another word from your list. Which one is it?")
    expect(position(w)).toBe('1 of 2')
    expect(button(w, 'Next')).toBeUndefined()
    expect(w.find('.back').exists()).toBe(false)
    expect(wordsApi.getBootstrap).toHaveBeenCalledTimes(1)
    const input = w.get('input[aria-label="Your answer"]')
    expect(input.attributes('readonly')).toBeUndefined()
    await write(w, 'reluctant')
    expect(postAnswer).toHaveBeenCalledTimes(2)
    expect(vi.mocked(postAnswer).mock.calls[1][0].id).toBe(vi.mocked(postAnswer).mock.calls[0][0].id)
    expect(w.text()).not.toContain("That's another word from your list.")
    expect(w.text()).toContain('✅ Correct')
  })

  it('does not skip on an unknown 409 code', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1), item(2)]))
    vi.mocked(postAnswer).mockRejectedValueOnce(new ApiError('http', 409, { error: 'something_else' }))
    const { w } = await mountView()
    await write(w, 'reluctant')
    expect(position(w)).toBe('1 of 2')
    expect(w.text()).toContain("Couldn't save")
    expect(button(w, 'Retry')).toBeDefined()
  })

  it('shows a words load error with Retry that reloads the words', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    wordsState.status = 'error'
    wordsState.error = new ApiError('network')
    const { w } = await mountView()
    expect(w.text()).toContain("Couldn't load your words.")
    expect(getToday).not.toHaveBeenCalled()
    await button(w, 'Retry')!.trigger('click')
    await flushPromises()
    expect(wordsApi.getBootstrap).toHaveBeenCalledTimes(1)
    expect(getToday).toHaveBeenCalledTimes(1)
    expect(position(w)).toBe('1 of 1')
  })

  it('shows an out-of-date message on a 400 with a way back to Today', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    vi.mocked(postAnswer).mockRejectedValueOnce(new ApiError('http', 400, { error: 'validation', issues: [] }))
    const { w, router } = await mountView()
    await write(w, 'reluctant')
    expect(w.text()).toContain('This session is out of date.')
    expect(button(w, 'Retry')).toBeUndefined()
    await button(w, 'Back to Today')!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('does not start the plan after unmounting mid-load', async () => {
    const d = deferred<TodayResponse>()
    vi.mocked(getToday).mockReturnValue(d.promise)
    const { w } = await mountView()
    w.unmount()
    d.resolve(today(null))
    await flushPromises()
    expect(startToday).not.toHaveBeenCalled()
  })
})

describe('SessionView final review', () => {
  it('asks for the summary of the pinned session date', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    vi.mocked(postAnswer).mockResolvedValue(answer('correct', { planComplete: true }))
    const { w } = await mountView()
    await write(w, 'reluctant')
    await next(w)
    expect(getSummary).toHaveBeenCalledWith('2026-10-17')
  })

  it('reloads the words when a plan item is missing from the store, then shows it', async () => {
    const late = word(6, 'late', [meaning({ id: 60, wordId: 6, description: 'meaning of late', progress: learning })])
    vi.mocked(wordsApi.getBootstrap).mockResolvedValue({ words: [...words, late], settings: { dailyLearning: 5, queueSize: 3, shuffleSession: false, varyPrompt: false } })
    vi.mocked(getToday).mockResolvedValue(today([item(6)]))
    const { w } = await mountView()
    expect(wordsApi.getBootstrap).toHaveBeenCalledTimes(1)
    expect(position(w)).toBe('1 of 1')
    expect(w.text()).toContain('meaning of late')
    expect(getSummary).not.toHaveBeenCalled()
  })

  it('does not reload the words when every plan item is in the store', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    await mountView()
    expect(wordsApi.getBootstrap).not.toHaveBeenCalled()
  })

  it('shows that a correct answer with a hint was not counted', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    vi.mocked(postAnswer).mockResolvedValue(answer('correct', { counted: false }))
    const { w } = await mountView()
    await button(w, 'Hint')!.trigger('click')
    await write(w, 'reluctant')
    expect(vi.mocked(postAnswer).mock.calls[0][0].usedHint).toBe(true)
    expect(w.get('[data-testid="feedback"]').text()).toBe('✅ Correct (hint used — not counted)')
  })

  describe('vanished card', () => {
    it('moves to the next card when the shown word is removed', async () => {
      vi.mocked(getToday).mockResolvedValue(today([item(1), item(2)]))
      const { w } = await mountView()
      expect(w.text()).toContain('meaning of reluctant')
      wordsState.words = words.slice(1)
      await flushPromises()
      expect(w.text()).toContain('meaning of eager')
    })

    it('clears feedback when the answered card vanishes, leaving the next card answerable', async () => {
      vi.mocked(getToday).mockResolvedValue(today([item(1), item(2)]))
      vi.mocked(postAnswer).mockResolvedValue(answer('correct'))
      const { w } = await mountView()
      await write(w, 'reluctant')
      expect(w.find('[data-testid="feedback"]').exists()).toBe(true)
      wordsState.words = words.slice(1)
      await flushPromises()
      expect(w.text()).toContain('meaning of eager')
      expect(w.find('[data-testid="feedback"]').exists()).toBe(false)
      await write(w, 'eager')
      expect(w.find('[data-testid="feedback"]').exists()).toBe(true)
    })

    it('ignores a late answer for a vanished card', async () => {
      vi.mocked(getToday).mockResolvedValue(today([item(1), item(2)]))
      const d = deferred<AnswerResponse>()
      vi.mocked(postAnswer).mockReturnValueOnce(d.promise)
      const { w } = await mountView()
      await write(w, 'reluctant')
      wordsState.words = words.slice(1)
      await flushPromises()
      expect(w.find('[data-testid="feedback"]').exists()).toBe(false)
      d.resolve(answer('wrong'))
      await flushPromises()
      expect(w.find('[data-testid="feedback"]').exists()).toBe(false)
      vi.mocked(postAnswer).mockResolvedValue(answer('correct'))
      await write(w, 'eager')
      expect(w.get('[data-testid="feedback"]').text()).toBe('✅ Correct')
      expect(button(w, 'Next')!.attributes('disabled')).toBeUndefined()
    })

    it('ends with the summary when the last card vanishes', async () => {
      vi.mocked(getToday).mockResolvedValue(today([item(1)]))
      const { w } = await mountView()
      wordsState.words = words.slice(1)
      await flushPromises()
      expect(getSummary).toHaveBeenCalledTimes(1)
      expect(w.text()).toContain('1 correct')
    })
  })

  describe('stale session on return', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it('goes back to Today when the device date is more than one day after the session date', async () => {
      vi.mocked(getToday).mockResolvedValue(today([item(1)]))
      const { router } = await mountView()
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 9, 18, 23, 0))
      document.dispatchEvent(new Event('visibilitychange'))
      await flushPromises()
      expect(router.currentRoute.value.path).toBe('/session')
      vi.setSystemTime(new Date(2026, 9, 19, 0, 30))
      document.dispatchEvent(new Event('visibilitychange'))
      await flushPromises()
      expect(router.currentRoute.value.path).toBe('/')
    })
  })
})

describe('SessionView Paper', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows "Saving your answer…" only after 1 s of pending', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    const d = deferred<AnswerResponse>()
    vi.mocked(postAnswer).mockReturnValue(d.promise)
    const { w } = await mountView()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await write(w, 'reluctant')
    const next = () => w.get('.card-actions button.btn-primary')
    vi.advanceTimersByTime(999)
    await flushPromises()
    expect(w.text()).not.toContain('Saving your answer…')
    expect(next().text()).toBe('Next')
    expect(next().attributes('disabled')).toBeDefined()
    vi.advanceTimersByTime(1)
    await flushPromises()
    expect(w.get('p[role="status"]').text()).toBe('Saving your answer…')
    expect(next().text()).toBe('Saving…')
    expect(next().attributes('disabled')).toBeDefined()
    expect(next().attributes('aria-busy')).toBe('true')
    d.resolve(answer('correct'))
    await flushPromises()
    expect(w.text()).not.toContain('Saving your answer…')
    expect(next().text()).toBe('Next')
    expect(next().attributes('disabled')).toBeUndefined()
  })

  it('pins Next in a bottom bar outside the flipping card, under the slow line', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    vi.mocked(postAnswer).mockReturnValue(new Promise<AnswerResponse>(() => {}))
    const { w } = await mountView()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await write(w, 'reluctant')
    vi.advanceTimersByTime(1000)
    await flushPromises()
    const bar = w.get('.card-actions')
    expect(bar.element.closest('.flip')).toBeNull()
    const [line, next] = Array.from(bar.element.children)
    expect(line.textContent).toBe('Saving your answer…')
    expect(next.tagName).toBe('BUTTON')
    expect(w.find('.flip .back button.btn-primary').exists()).toBe(false)
  })

  it('pins Knew it / Didn\'t in the bottom bar outside the flipping card', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1, { kind: 'intro', mode: 'choose' })]))
    const { w } = await mountView()
    expect(w.find('.card-actions').exists()).toBe(false)
    await button(w, 'Show word')!.trigger('click')
    expect(w.get('.flip .back').text()).toContain('reluctant')
    const bar = w.get('.card-actions')
    expect(bar.element.closest('.flip')).toBeNull()
    expect(bar.findAll('button').map((b) => b.text())).toEqual(['Knew it', "Didn't"])
    await button(w, "Didn't")!.trigger('click')
    await flushPromises()
    expect(modeLabel(w)).toBe('Choose')
    expect(w.find('.card-actions').exists()).toBe(false)
  })

  it('never shows the slow line for an ungraded practice card', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    vi.mocked(postAnswer).mockResolvedValue(answer('wrong'))
    const { w } = await mountView()
    await write(w, 'zzzz')
    await next(w)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await write(w, 'zzzz')
    vi.advanceTimersByTime(2000)
    await flushPromises()
    expect(w.text()).not.toContain('Saving your answer…')
    expect(button(w, 'Next')!.attributes('disabled')).toBeUndefined()
  })

  it('shows the progress line after the save is acked', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    const d = deferred<AnswerResponse>()
    vi.mocked(postAnswer).mockReturnValue(d.promise)
    const { w } = await mountView()
    await write(w, 'reluctant')
    expect(w.find('[data-testid="progress-line"]').exists()).toBe(false)
    d.resolve(
      answer('correct', {
        counted: true,
        meaning: { ...m1, progress: progress({ stage: 'learning', level: 1, levelCorrect: 1 }) },
      }),
    )
    await flushPromises()
    expect(w.get('[data-testid="progress-line"]').text()).toBe('Level 1 · 1 more correct to level 2')
  })

  it('timeout then Retry reuses the id', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    const d = deferred<AnswerResponse>()
    vi.mocked(postAnswer).mockRejectedValueOnce(new ApiError('network')).mockReturnValueOnce(d.promise)
    const { w } = await mountView()
    await write(w, 'reluctant')
    expect(w.text()).toContain("Couldn't save — check your connection")
    expect(button(w, 'Next')).toBeUndefined()
    await button(w, 'Retry')!.trigger('click')
    await flushPromises()
    expect(postAnswer).toHaveBeenCalledTimes(2)
    expect(vi.mocked(postAnswer).mock.calls[1][0].id).toBe(vi.mocked(postAnswer).mock.calls[0][0].id)
    expect(button(w, 'Next')!.attributes('disabled')).toBeDefined()
    d.resolve(answer('correct'))
    await flushPromises()
    expect(button(w, 'Next')!.attributes('disabled')).toBeUndefined()
  })

  it('swaps the words Retry for the skeleton while the words load', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    wordsState.status = 'error'
    wordsState.error = new ApiError('network')
    const d = deferred<Awaited<ReturnType<typeof wordsApi.getBootstrap>>>()
    vi.mocked(wordsApi.getBootstrap).mockReturnValue(d.promise)
    const { w } = await mountView()
    const retry = button(w, 'Retry')!
    await retry.trigger('click')
    await retry.trigger('click')
    await flushPromises()
    expect(wordsApi.getBootstrap).toHaveBeenCalledTimes(1)
    expect(button(w, 'Retry')).toBeUndefined()
    expect(w.find('.skeleton').exists()).toBe(true)
    d.resolve({ words, settings: { dailyLearning: 5, queueSize: 3, shuffleSession: false, varyPrompt: false } })
    await flushPromises()
    expect(position(w)).toBe('1 of 1')
  })

  it('a double tap on the answer Retry sends one request', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    const d = deferred<AnswerResponse>()
    vi.mocked(postAnswer).mockRejectedValueOnce(new ApiError('network')).mockReturnValueOnce(d.promise)
    const { w } = await mountView()
    await write(w, 'reluctant')
    const retry = button(w, 'Retry')!
    await retry.trigger('click')
    await retry.trigger('click')
    await flushPromises()
    expect(postAnswer).toHaveBeenCalledTimes(2)
    d.resolve(answer('correct'))
    await flushPromises()
    expect(button(w, 'Next')!.attributes('disabled')).toBeUndefined()
  })

  it('shows a skeleton while loading', async () => {
    vi.mocked(getToday).mockReturnValue(new Promise(() => {}))
    const { w } = await mountView()
    expect(w.get('[role="status"]').text()).toBe('Loading…')
    expect(w.find('.skeleton').exists()).toBe(true)
  })

  it('labels the mode in the header', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1, { kind: 'intro', mode: 'choose' })]))
    const { w } = await mountView()
    expect(modeLabel(w)).toBe('Flashcard')
    await button(w, 'Show word')!.trigger('click')
    await button(w, 'Knew it')!.trigger('click')
    await flushPromises()
    expect(modeLabel(w)).toBe('Choose')
  })

  it('flips the card to the feedback when answered', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    vi.mocked(postAnswer).mockResolvedValue(answer('correct'))
    const { w } = await mountView()
    expect(w.find('.session-card .inner.flipped').exists()).toBe(false)
    await write(w, 'reluctant')
    expect(w.find('.session-card .inner.flipped').exists()).toBe(true)
    expect(w.find('.session-card .back [data-testid="feedback"]').exists()).toBe(true)
  })

  it('hides the tab bar while answering and restores it on leave', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    const { w } = await mountView()
    expect(chrome.studying).toBe(true)
    w.unmount()
    expect(chrome.studying).toBe(false)
  })

  it('Close returns to Today', async () => {
    vi.mocked(getToday).mockResolvedValue(today([item(1)]))
    const { w, router } = await mountView()
    await w.get('button[aria-label="Close"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/')
  })
})
