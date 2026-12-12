import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import WordsView from '../../src/app/views/WordsView.vue'
import { wordsState } from '../../src/app/store/words'
import { ApiError } from '../../src/app/api'
import { deleteMeaning, deleteWord, learnNext, wordsApi } from '../../src/app/wordsApi'
import { meaning, progress, word } from './fixtures'

vi.mock('../../src/app/wordsApi')

async function mountView(path = '/words') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/words', component: WordsView }, { path: '/:p(.*)*', component: { template: '<div/>' } }],
  })
  await router.push(path)
  await router.isReady()
  return mount(WordsView, { global: { plugins: [router] } })
}

const bank = word(1, 'bank', [
  meaning({ id: 10, wordId: 1, position: 1, partOfSpeech: 'noun', description: 'side of a [rivière] river' }),
  meaning({
    id: 11, wordId: 1, position: 2, description: 'money place',
    progress: progress({ stage: 'review', dueDate: '2026-10-20', correctCount: 3, wrongCount: 1 }),
  }),
])
const apple = word(2, 'apple', [meaning({ id: 20, wordId: 2, description: 'a fruit' })])

function button(w: ReturnType<typeof mount>, label: string) {
  return w.findAll('button').filter((b) => b.text() === label)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 9, 17))
  vi.mocked(deleteWord).mockReset()
  vi.mocked(deleteMeaning).mockReset()
  vi.mocked(learnNext).mockReset()
  vi.mocked(wordsApi.getBootstrap).mockReset()
  wordsState.words = [apple, bank]
  wordsState.status = 'ready'
  wordsState.error = null
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('WordsView', () => {
  it('renders words alphabetically and filters by search', async () => {
    const w = await mountView()
    const names = w.findAll('[data-testid="word-toggle"] .word').map((e) => e.text())
    expect(names).toEqual(['apple', 'bank'])
    await w.find('input[type="search"]').setValue('riv')
    expect(w.findAll('[data-testid="word-toggle"] .word').map((e) => e.text())).toEqual(['bank'])
  })

  it('expands a word to show meanings, badges and next review', async () => {
    const w = await mountView()
    expect(w.text()).not.toContain('money place')
    await w.findAll('[data-testid="word-toggle"]')[1].trigger('click')
    expect(w.findAll('[data-testid="meaning"]')).toHaveLength(2)
    expect(w.text()).toContain('New')
    expect(w.text()).toContain('Review')
    expect(w.text()).toContain('Next review: Oct 20')
    expect(w.text()).toContain('✓ 3 · ✗ 1')
    expect(w.find('.hint').text()).toBe('rivière')
  })

  it('scrolls the word named by ?open= into view', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    try {
      const w = await mountView('/words?open=1')
      await flushPromises()
      expect(scroll).toHaveBeenCalledWith({ block: 'start' })
      w.unmount()
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
    }
  })

  it('expands the word named by ?open=', async () => {
    const w = await mountView('/words?open=1')
    expect(w.text()).toContain('money place')
  })

  it('shows first-studied and graduated dates on a meaning', async () => {
    wordsState.words = [
      word(1, 'bank', [
        meaning({ id: 11, wordId: 1, progress: progress({ stage: 'known', firstStudiedDate: '2026-10-10', graduatedDate: '2026-10-14' }) }),
      ]),
    ]
    const w = await mountView('/words?open=1')
    expect(w.text()).toContain('First studied Oct 10')
    expect(w.text()).toContain('Graduated Oct 14')
  })

  it('shows Learn next only on new meanings and upserts the result', async () => {
    const w = await mountView('/words?open=1')
    expect(button(w, 'Learn next')).toHaveLength(1)
    const updated = word(1, 'bank', [
      meaning({ id: 10, wordId: 1, description: 'x', progress: progress({ stage: 'learning', level: 1 }) }),
      bank.meanings[1],
    ])
    vi.mocked(learnNext).mockResolvedValue({ word: updated })
    await button(w, 'Learn next')[0].trigger('click')
    await flushPromises()
    expect(learnNext).toHaveBeenCalledWith(10)
    expect(wordsState.words.find((x) => x.id === 1)).toEqual(updated)
    expect(button(w, 'Learn next')).toHaveLength(0)
  })

  it('does not delete a word when confirm is declined', async () => {
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    const w = await mountView('/words?open=1')
    await button(w, 'Delete').find((b) => b.attributes('data-scope') === 'word')!.trigger('click')
    expect(confirm).toHaveBeenCalledWith('Delete "bank" and all its history?')
    expect(deleteWord).not.toHaveBeenCalled()
  })

  it('deletes a word when confirmed', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(deleteWord).mockResolvedValue({ deletedWordId: 1 })
    const w = await mountView('/words?open=1')
    await button(w, 'Delete').find((b) => b.attributes('data-scope') === 'word')!.trigger('click')
    await flushPromises()
    expect(deleteWord).toHaveBeenCalledWith(1)
    expect(wordsState.words.map((x) => x.id)).toEqual([2])
    expect(w.text()).not.toContain('bank')
  })

  it('removes the word when deleting its last meaning', async () => {
    const confirm = vi.fn(() => true)
    vi.stubGlobal('confirm', confirm)
    vi.mocked(deleteMeaning).mockResolvedValue({ word: null, deletedWordId: 2 })
    const w = await mountView('/words?open=2')
    await button(w, 'Delete').find((b) => b.attributes('data-scope') === 'meaning')!.trigger('click')
    await flushPromises()
    expect(confirm).toHaveBeenCalledWith('This is the only meaning — delete "apple" and all its history?')
    expect(deleteMeaning).toHaveBeenCalledWith(20)
    expect(wordsState.words.map((x) => x.id)).toEqual([1])
  })

  it('uses the plain confirm text when the word has several meanings', async () => {
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    const w = await mountView('/words?open=1')
    await button(w, 'Delete').find((b) => b.attributes('data-scope') === 'meaning')!.trigger('click')
    expect(confirm).toHaveBeenCalledWith('Delete this meaning and its history?')
  })

  it('refreshes the store and says so on a stale 404', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(deleteWord).mockRejectedValue(new ApiError('http', 404, { error: 'not_found' }))
    vi.mocked(wordsApi.getBootstrap).mockResolvedValue({ words: [apple], settings: { dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: false } })
    const w = await mountView('/words?open=1')
    await button(w, 'Delete').find((b) => b.attributes('data-scope') === 'word')!.trigger('click')
    await flushPromises()
    expect(w.find('[role="alert"]').text()).toBe('This word changed on another device — refreshed.')
    expect(wordsApi.getBootstrap).toHaveBeenCalled()
    expect(wordsState.words.map((x) => x.id)).toEqual([2])
  })

  it('shows a Next up tag instead of Learn next once queued', async () => {
    wordsState.words = [
      word(3, 'cat', [meaning({ id: 30, wordId: 3, progress: progress({ learnNextAt: '2026-10-17T10:00:00Z' }) })]),
    ]
    const w = await mountView('/words?open=3')
    expect(button(w, 'Learn next')).toHaveLength(0)
    expect(w.text()).toContain('Next up')
  })

  it('sets autocorrect-off attributes on the search input', async () => {
    const w = await mountView()
    const el = w.find('input[type="search"]')
    expect(el.attributes('autocapitalize')).toBe('off')
    expect(el.attributes('autocorrect')).toBe('off')
    expect(el.attributes('spellcheck')).toBe('false')
  })

  it('upserts the word when deleting one of several meanings', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true))
    const left = word(1, 'bank', [bank.meanings[1]])
    vi.mocked(deleteMeaning).mockResolvedValue({ word: left, deletedWordId: null })
    const w = await mountView('/words?open=1')
    await button(w, 'Delete').find((b) => b.attributes('data-scope') === 'meaning')!.trigger('click')
    await flushPromises()
    expect(wordsState.words.find((x) => x.id === 1)).toEqual(left)
  })

  it('shows an inline error and keeps the store when an action fails', async () => {
    vi.mocked(learnNext).mockRejectedValue(new ApiError('network'))
    const w = await mountView('/words?open=1')
    await button(w, 'Learn next')[0].trigger('click')
    await flushPromises()
    expect(w.find('[role="alert"]').text()).toContain('Network error')
    expect(wordsState.words).toEqual([apple, bank])
  })

  it('typing an unknown word offers + Add that links with the trimmed text', async () => {
    const w = await mountView()
    expect(w.find('.add-card').text()).toContain('+ New word')
    await w.find('input[type="search"]').setValue('  serendipity ')
    const card = w.find('.add-card')
    expect(card.text()).toContain('+ Add “serendipity”')
    expect(card.text()).toContain('Not in your list yet')
    expect(card.attributes('href')).toContain('text=serendipity')
    expect(card.attributes('href')).not.toContain('%20')
    expect(w.text()).toContain('No matches.')
  })

  it('no Add card for an exact match', async () => {
    const w = await mountView()
    await w.find('input[type="search"]').setValue('Bank ')
    expect(w.find('.add-card').exists()).toBe(false)
    expect(w.findAll('[data-testid="word-toggle"]')).toHaveLength(1)
  })

  it('shows Deleting… on the word being deleted', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true))
    let release!: (v: { deletedWordId: number }) => void
    vi.mocked(deleteWord).mockReturnValue(new Promise((r) => (release = r)))
    const w = await mountView('/words?open=1')
    await button(w, 'Delete').find((b) => b.attributes('data-scope') === 'word')!.trigger('click')
    expect(button(w, 'Deleting…')).toHaveLength(1)
    expect(button(w, 'Deleting…')[0].attributes('data-scope')).toBe('word')
    expect(button(w, 'Delete')).toHaveLength(2)
    release({ deletedWordId: 1 })
    await flushPromises()
    expect(button(w, 'Deleting…')).toHaveLength(0)
  })

  it('shows Adding… on the Learn next being sent, once for repeated taps', async () => {
    let release!: (v: { word: typeof bank }) => void
    vi.mocked(learnNext).mockReturnValue(new Promise((r) => (release = r)))
    const w = await mountView('/words?open=1')
    await button(w, 'Learn next')[0].trigger('click')
    expect(button(w, 'Adding…')).toHaveLength(1)
    await button(w, 'Adding…')[0].trigger('click')
    expect(learnNext).toHaveBeenCalledTimes(1)
    release({ word: bank })
    await flushPromises()
  })

  it('shows one chip with a count when meanings share a stage', async () => {
    const learning = progress({ stage: 'learning', level: 1 })
    wordsState.words = [word(1, 'bank', [meaning({ id: 1, wordId: 1, progress: learning }), meaning({ id: 2, wordId: 1, position: 2, progress: learning })])]
    const w = await mountView()
    const chips = w.findAll('.chip')
    expect(chips.map((c) => c.text())).toEqual(['Learning L1 ×2'])
  })

  it('shows a coloured chip for each distinct stage on the card', async () => {
    const w = await mountView()
    const chips = w.findAll('li')[1].findAll('.chip')
    expect(chips.map((c) => c.text())).toEqual(['New', 'Review · Oct 20'])
    expect(chips[1].classes()).toContain('tone-review')
    expect(w.findAll('li')[1].text()).toContain('2 meanings')
    expect(w.findAll('li')[0].text()).toContain('apple')
  })

  it('shows the empty state, loading state and retry', async () => {
    wordsState.words = []
    let w = await mountView()
    expect(w.text()).toContain('No words yet.')
    expect(w.find('a[href="/words/new"]').exists()).toBe(true)

    wordsState.status = 'loading'
    w = await mountView()
    expect(w.text()).toContain('Loading…')
    expect(w.text()).not.toContain('No words yet.')

    wordsState.status = 'error'
    wordsState.error = new ApiError('network')
    w = await mountView()
    expect(button(w, 'Retry')).toHaveLength(1)
    expect(w.text()).not.toContain('No words yet.')
  })
})
