import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import WordEditView from '../../src/app/views/WordEditView.vue'
import { wordsState } from '../../src/app/store/words'
import { ApiError } from '../../src/app/api'
import { addMeanings, createWord, deleteMeaning, renameWord, updateMeaning, wordsApi } from '../../src/app/wordsApi'
import { meaning, word } from './fixtures'

vi.mock('../../src/app/wordsApi')

async function mountView(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/words/new', component: WordEditView },
      { path: '/words/:id/edit', component: WordEditView },
      { path: '/:p(.*)*', component: { template: '<div/>' } },
    ],
  })
  await router.push(path)
  await router.isReady()
  const w = mount(WordEditView, { global: { plugins: [router] } })
  return { w, router }
}

const bank = word(1, 'bank', [
  meaning({ id: 10, wordId: 1, position: 1, partOfSpeech: 'noun', description: 'side of a river' }),
  meaning({ id: 11, wordId: 1, position: 2, description: 'money place' }),
])

function button(w: ReturnType<typeof mount>, label: string) {
  return w.findAll('button').filter((b) => b.text() === label)
}

beforeEach(() => {
  for (const f of [createWord, renameWord, addMeanings, updateMeaning, deleteMeaning]) vi.mocked(f).mockReset()
  vi.mocked(wordsApi.getBootstrap).mockReset()
  wordsState.words = [bank]
  wordsState.status = 'ready'
  wordsState.error = null
})
afterEach(() => vi.unstubAllGlobals())

describe('WordEditView', () => {
  it('creates a new word and returns to the top of the list', async () => {
    const created = word(5, 'reluctant')
    vi.mocked(createWord).mockResolvedValue({ word: created })
    const { w, router } = await mountView('/words/new')
    await w.find('[data-testid="word-input"]').setValue('reluctant')
    await w.find('[data-testid="description"]').setValue('unwilling [неохочий]')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(createWord).toHaveBeenCalledWith({
      text: 'reluctant',
      meanings: [{ partOfSpeech: null, description: 'unwilling [неохочий]', examples: [], alsoAccept: [] }],
    })
    expect(router.currentRoute.value.fullPath).toBe('/words')
    expect(wordsState.words.some((x) => x.id === 5)).toBe(true)
  })

  it('shows validation errors and makes no API call', async () => {
    const { w } = await mountView('/words/new')
    await w.find('[data-testid="word-input"]').setValue('x')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('Meaning 1: description is required')
    expect(createWord).not.toHaveBeenCalled()
  })

  it('offers to add meanings to an existing word on duplicate', async () => {
    vi.mocked(createWord).mockRejectedValue(new ApiError('http', 409, { error: 'duplicate_word', word: bank }))
    const added = word(1, 'bank', [...bank.meanings, meaning({ id: 12, wordId: 1, position: 3 })])
    vi.mocked(addMeanings).mockResolvedValue({ word: added })
    const { w, router } = await mountView('/words/new')
    await w.find('[data-testid="word-input"]').setValue('Bank')
    await w.find('[data-testid="description"]').setValue('a bench')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('"bank" is already in your list.')
    await button(w, 'Add as new meaning(s) of "bank"')[0].trigger('click')
    await flushPromises()
    expect(addMeanings).toHaveBeenCalledWith(1, [
      { partOfSpeech: null, description: 'a bench', examples: [], alsoAccept: [] },
    ])
    expect(router.currentRoute.value.fullPath).toBe('/words')
  })

  it('pre-fills edit mode and updates only the changed meaning', async () => {
    vi.mocked(updateMeaning).mockResolvedValue({ word: bank })
    const { w, router } = await mountView('/words/1/edit')
    const descs = w.findAll('[data-testid="description"]')
    expect(descs).toHaveLength(2)
    expect((descs[0].element as HTMLTextAreaElement).value).toBe('side of a river')
    await descs[1].setValue('a financial institution')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(renameWord).not.toHaveBeenCalled()
    expect(addMeanings).not.toHaveBeenCalled()
    expect(updateMeaning).toHaveBeenCalledTimes(1)
    expect(updateMeaning).not.toHaveBeenCalledWith(10, expect.anything())
    expect(updateMeaning).toHaveBeenCalledWith(11, {
      partOfSpeech: null, description: 'a financial institution', examples: [], alsoAccept: [],
    })
    expect(router.currentRoute.value.fullPath).toBe('/words?open=1')
  })

  it('renames, and stops on a rename conflict', async () => {
    vi.mocked(renameWord).mockRejectedValue(new ApiError('http', 409, { error: 'duplicate_word', word: word(9, 'Banc') }))
    const { w } = await mountView('/words/1/edit')
    await w.find('[data-testid="word-input"]').setValue('Banc')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('"Banc" already exists.')
    expect(updateMeaning).not.toHaveBeenCalled()
  })

  it('?add=1 opens an extra empty block and saves exactly one new meaning', async () => {
    vi.mocked(updateMeaning).mockResolvedValue({ word: bank })
    vi.mocked(addMeanings).mockResolvedValue({ word: bank })
    const { w } = await mountView('/words/1/edit?add=1')
    const descs = w.findAll('[data-testid="description"]')
    expect(descs).toHaveLength(3)
    await descs[2].setValue('a bench')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(addMeanings).toHaveBeenCalledTimes(1)
    expect(addMeanings).toHaveBeenCalledWith(1, [
      { partOfSpeech: null, description: 'a bench', examples: [], alsoAccept: [] },
    ])
  })

  it('deletes a meaning after confirm', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(deleteMeaning).mockResolvedValue({ word: word(1, 'bank', [bank.meanings[0]]), deletedWordId: null })
    const { w } = await mountView('/words/1/edit')
    await button(w, 'Delete this meaning')[1].trigger('click')
    await flushPromises()
    expect(deleteMeaning).toHaveBeenCalledWith(11)
    expect(wordsState.words[0].meanings).toHaveLength(1)
    vi.unstubAllGlobals()
  })

  it('removes the word and goes to the list when the last meaning is deleted', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true))
    const solo = word(2, 'apple', [meaning({ id: 20, wordId: 2 })])
    wordsState.words = [solo]
    vi.mocked(deleteMeaning).mockResolvedValue({ word: null, deletedWordId: 2 })
    const { w, router } = await mountView('/words/2/edit')
    await button(w, 'Delete this meaning')[0].trigger('click')
    await flushPromises()
    expect(wordsState.words).toEqual([])
    expect(router.currentRoute.value.fullPath).toBe('/words')
    vi.unstubAllGlobals()
  })

  it('shows Loading… then Word not found', async () => {
    wordsState.status = 'loading'
    const { w } = await mountView('/words/99/edit')
    expect(w.text()).toContain('Loading…')
    wordsState.status = 'ready'
    await flushPromises()
    expect(w.text()).toContain('Word not found')
  })

  it('shows an inline error and keeps the form on a network failure', async () => {
    vi.mocked(createWord).mockRejectedValue(new ApiError('network'))
    const { w } = await mountView('/words/new')
    await w.find('[data-testid="word-input"]').setValue('x')
    await w.find('[data-testid="description"]').setValue('y')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('Network error')
    expect((w.find('[data-testid="word-input"]').element as HTMLInputElement).value).toBe('x')
  })

  it('sets autocorrect-off attributes on the word and also-accept inputs', async () => {
    const { w } = await mountView('/words/new')
    for (const sel of ['[data-testid="word-input"]', '[data-testid="also-accept"]']) {
      const el = w.find(sel)
      expect(el.attributes('autocapitalize')).toBe('off')
      expect(el.attributes('autocorrect')).toBe('off')
      expect(el.attributes('spellcheck')).toBe('false')
    }
    const ex = w.find('[data-testid="examples"]')
    expect(ex.attributes('autocapitalize')).toBe('off')
    expect(ex.attributes('autocorrect')).toBe('off')
    expect(ex.attributes('spellcheck')).toBe('false')
  })

  it('retries only the remaining calls after a partial failure (addMeanings failed)', async () => {
    const updated = word(1, 'bank', [bank.meanings[0], { ...bank.meanings[1], description: 'changed' }])
    vi.mocked(updateMeaning).mockResolvedValue({ word: updated })
    vi.mocked(addMeanings).mockRejectedValueOnce(new ApiError('network')).mockResolvedValue({ word: updated })
    const { w } = await mountView('/words/1/edit?add=1')
    const descs = w.findAll('[data-testid="description"]')
    await descs[1].setValue('changed')
    await descs[2].setValue('a bench')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('Some changes were saved; tap Save to retry the rest.')
    expect(wordsState.words[0].meanings[1].description).toBe('changed')
    vi.mocked(updateMeaning).mockClear()
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(updateMeaning).not.toHaveBeenCalled()
    expect(renameWord).not.toHaveBeenCalled()
    expect(addMeanings).toHaveBeenCalledTimes(2)
    expect(addMeanings).toHaveBeenLastCalledWith(1, [
      { partOfSpeech: null, description: 'a bench', examples: [], alsoAccept: [] },
    ])
  })

  it('does not re-send a rename after updateMeaning failed', async () => {
    vi.mocked(renameWord).mockResolvedValue({ word: word(1, 'Banc', bank.meanings) })
    vi.mocked(updateMeaning).mockRejectedValueOnce(new ApiError('network')).mockResolvedValue({ word: bank })
    const { w } = await mountView('/words/1/edit')
    await w.find('[data-testid="word-input"]').setValue('Banc')
    await w.findAll('[data-testid="description"]')[0].setValue('edited')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('Some changes were saved; tap Save to retry the rest.')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(renameWord).toHaveBeenCalledTimes(1)
    expect(updateMeaning).toHaveBeenCalledTimes(2)
  })

  it('removes an unsaved block locally without confirm or API call', async () => {
    const confirmFn = vi.fn(() => true)
    vi.stubGlobal('confirm', confirmFn)
    const { w } = await mountView('/words/1/edit?add=1')
    expect(button(w, 'Remove')).toHaveLength(1)
    await button(w, 'Remove')[0].trigger('click')
    expect(w.findAll('[data-testid="description"]')).toHaveLength(2)
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(addMeanings).not.toHaveBeenCalled()
    expect(confirmFn).not.toHaveBeenCalled()
    expect(deleteMeaning).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('keeps at least one block in new-word mode', async () => {
    const { w } = await mountView('/words/new')
    expect(button(w, 'Remove')).toHaveLength(0)
  })

  it('disables meaning delete buttons while saving', async () => {
    let release!: () => void
    vi.mocked(updateMeaning).mockReturnValue(new Promise((r) => { release = () => r({ word: bank }) }))
    const { w } = await mountView('/words/1/edit')
    await w.findAll('[data-testid="description"]')[0].setValue('edited')
    await w.find('form').trigger('submit')
    await flushPromises()
    for (const b of button(w, 'Delete this meaning')) expect(b.attributes('disabled')).toBeDefined()
    release()
    await flushPromises()
  })

  it('uses the only-meaning confirm text when deleting the last meaning', async () => {
    const confirmFn = vi.fn(() => false)
    vi.stubGlobal('confirm', confirmFn)
    wordsState.words = [word(2, 'apple', [meaning({ id: 20, wordId: 2 })])]
    const { w } = await mountView('/words/2/edit')
    await button(w, 'Delete this meaning')[0].trigger('click')
    expect(confirmFn).toHaveBeenCalledWith('This is the only meaning — delete "apple" and all its history?')
    expect(deleteMeaning).not.toHaveBeenCalled()
  })

  it('blocks deleting the only saved meaning while unsaved blocks exist', async () => {
    const confirmFn = vi.fn(() => true)
    vi.stubGlobal('confirm', confirmFn)
    wordsState.words = [word(2, 'apple', [meaning({ id: 20, wordId: 2 })])]
    const { w } = await mountView('/words/2/edit?add=1')
    await button(w, 'Delete this meaning')[0].trigger('click')
    await flushPromises()
    expect(w.text()).toContain('Save the new meaning first, then delete this one.')
    expect(confirmFn).not.toHaveBeenCalled()
    expect(deleteMeaning).not.toHaveBeenCalled()
  })

  it('does not double the period in the partial-save message', async () => {
    vi.mocked(renameWord).mockResolvedValue({ word: word(1, 'x', bank.meanings) })
    vi.mocked(updateMeaning).mockRejectedValue(new ApiError('http', 409, { error: 'duplicate_word', word: bank }))
    const { w } = await mountView('/words/1/edit')
    await w.find('[data-testid="word-input"]').setValue('x')
    await w.findAll('[data-testid="description"]')[0].setValue('edited')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('"x" already exists. Some changes were saved; tap Save to retry the rest.')
    expect(w.text()).not.toContain('..')
  })

  it('shows an error with Retry when the first load failed', async () => {
    wordsState.status = 'error'
    wordsState.error = new ApiError('network')
    vi.mocked(wordsApi.getBootstrap).mockResolvedValue({ words: [bank], settings: { dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: false } })
    const { w } = await mountView('/words/1/edit')
    expect(w.text()).not.toContain('Loading…')
    expect(w.text()).toContain('Could not load words.')
    await button(w, 'Retry')[0].trigger('click')
    await flushPromises()
    expect(wordsApi.getBootstrap).toHaveBeenCalled()
    expect(w.findAll('[data-testid="description"]')).toHaveLength(2)
  })

  it('shows server validation issues inline', async () => {
    vi.mocked(createWord).mockRejectedValue(
      new ApiError('http', 400, { error: 'validation', issues: ['text: Too big', 'meanings.0.examples: nope'] }),
    )
    const { w } = await mountView('/words/new')
    await w.find('[data-testid="word-input"]').setValue('x')
    await w.find('[data-testid="description"]').setValue('y')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('text: Too big')
    expect(w.text()).toContain('meanings.0.examples: nope')
    expect(w.text()).not.toContain('Server error (400)')
  })

  it('refreshes on a stale 404 or non-duplicate 409', async () => {
    vi.mocked(wordsApi.getBootstrap).mockResolvedValue({ words: [bank], settings: { dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: false } })
    vi.mocked(updateMeaning).mockRejectedValue(new ApiError('http', 404, { error: 'not_found' }))
    const { w } = await mountView('/words/1/edit')
    await w.findAll('[data-testid="description"]')[0].setValue('edited')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('This word changed on another device — refreshed.')
    expect(wordsApi.getBootstrap).toHaveBeenCalled()
  })

  it('prefills the word from ?text=', async () => {
    const { w } = await mountView('/words/new?text=%20serendipity%20')
    expect((w.find('[data-testid="word-input"]').element as HTMLInputElement).value).toBe('serendipity')
  })

  it('ignores a blank ?text=', async () => {
    const { w } = await mountView('/words/new?text=%20%20')
    expect((w.find('[data-testid="word-input"]').element as HTMLInputElement).value).toBe('')
  })

  it('ignores ?text= when editing', async () => {
    const { w } = await mountView('/words/1/edit?text=other')
    expect((w.find('[data-testid="word-input"]').element as HTMLInputElement).value).toBe('bank')
  })

  it('picks a part of speech with pills', async () => {
    vi.mocked(createWord).mockResolvedValue({ word: word(5, 'run') })
    const { w } = await mountView('/words/new')
    await w.find('[data-testid="word-input"]').setValue('run')
    await w.find('[data-testid="description"]').setValue('to move fast')
    await w.find('[data-testid="pos"]').findAll('button').filter((b) => b.text() === 'verb')[0].trigger('click')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(createWord).toHaveBeenCalledWith({
      text: 'run',
      meanings: [{ partOfSpeech: 'verb', description: 'to move fast', examples: [], alsoAccept: [] }],
    })
  })

  it('Save shows Saving… and ignores repeat taps', async () => {
    let release!: () => void
    vi.mocked(createWord).mockReturnValue(new Promise((r) => { release = () => r({ word: word(5, 'x') }) }))
    const { w } = await mountView('/words/new')
    await w.find('[data-testid="word-input"]').setValue('x')
    await w.find('[data-testid="description"]').setValue('y')
    const save = w.find('button[type="submit"]')
    await save.trigger('click')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(save.text()).toContain('Saving…')
    expect(save.attributes('aria-busy')).toBe('true')
    await w.find('form').trigger('submit')
    expect(createWord).toHaveBeenCalledTimes(1)
    release()
    await flushPromises()
  })

  it('only the tapped meaning shows Deleting…', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(deleteMeaning).mockReturnValue(new Promise(() => {}))
    const { w } = await mountView('/words/1/edit')
    await button(w, 'Delete this meaning')[1].trigger('click')
    expect(button(w, 'Deleting…')).toHaveLength(1)
  })

  it('Delete shows Deleting… while the request runs', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true))
    let release!: () => void
    vi.mocked(deleteMeaning).mockReturnValue(
      new Promise((r) => { release = () => r({ word: word(1, 'bank', [bank.meanings[0]]), deletedWordId: null }) }),
    )
    const { w } = await mountView('/words/1/edit')
    const del = button(w, 'Delete this meaning')[1]
    await del.trigger('click')
    await del.trigger('click')
    expect(deleteMeaning).toHaveBeenCalledTimes(1)
    expect(w.text()).toContain('Deleting…')
    release()
    await flushPromises()
  })
})
