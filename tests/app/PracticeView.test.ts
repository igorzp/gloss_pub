import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import PracticeView from '../../src/app/views/PracticeView.vue'
import ChooseCard from '../../src/app/components/cards/ChooseCard.vue'
import WriteCard from '../../src/app/components/cards/WriteCard.vue'
import { wordsState } from '../../src/app/store/words'
import { updateMeaning, wordsApi } from '../../src/app/wordsApi'
import { chrome } from '../../src/app/chrome'
import { postAnswer } from '../../src/app/sessionApi'
import type { Stage } from '../../src/shared/types'
import { meaning, progress, word } from './fixtures'

vi.mock('../../src/app/sessionApi')
vi.mock('../../src/app/wordsApi')
enableAutoUnmount(afterEach)

const spec: Array<[string, Stage]> = [['reluctant', 'known'], ['eager', 'learning'], ['brave', 'learning'], ['table', 'new']]
const words = spec.map(([t, stage], i) =>
  word(i + 1, t, [
    meaning({ id: (i + 1) * 10, wordId: i + 1, description: `meaning of ${t}`, progress: progress({ stage, level: stage === 'learning' ? 1 : null }) }),
  ]),
)

async function mountView(rng = () => 0) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div>today</div>' } },
      { path: '/practice', component: PracticeView },
    ],
  })
  await router.push('/practice')
  await router.isReady()
  const w = mount(PracticeView, { props: { rng }, global: { plugins: [router] } })
  await flushPromises()
  return { w, router }
}

type W = ReturnType<typeof mount>
const button = (w: W, label: string) => w.findAll('button').find((b) => b.text() === label)
async function click(w: W, label: string) {
  await button(w, label)!.trigger('click')
  await flushPromises()
}
async function write(w: W, value: string) {
  await w.get('input[aria-label="Your answer"]').setValue(value)
  await w.get('form').trigger('submit')
  await flushPromises()
}

let fetchSpy: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  window.sessionStorage.clear()
  fetchSpy = vi.spyOn(globalThis, 'fetch')
  vi.mocked(postAnswer).mockReset()
  vi.mocked(updateMeaning).mockReset()
  wordsState.words = structuredClone(words)
  wordsState.settings = { dailyLearning: 5, queueSize: 3, shuffleSession: false, varyPrompt: false }
  wordsState.status = 'ready'
  wordsState.error = null
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('PracticeView', () => {
  it.each([true, false])('passes varyPrompt=%s from settings to the cards', async (varyPrompt) => {
    wordsState.settings = { dailyLearning: 5, queueSize: 3, shuffleSession: false, varyPrompt }
    const { w } = await mountView()
    await click(w, 'Learning')
    await click(w, 'Write')
    await click(w, 'Start practice')
    expect(w.findComponent(WriteCard).props('varyPrompt')).toBe(varyPrompt)
    expect(w.findComponent(WriteCard).props('rng')).toBeTypeOf('function')
  })

  it.each([true, false])('passes varyPrompt=%s to Choose cards', async (varyPrompt) => {
    wordsState.settings = { dailyLearning: 5, queueSize: 3, shuffleSession: false, varyPrompt }
    const { w } = await mountView()
    await click(w, 'Learning')
    await click(w, 'Choose')
    await click(w, 'Start practice')
    expect(w.findComponent(ChooseCard).props('varyPrompt')).toBe(varyPrompt)
  })

  it('Close during a run returns to setup and shows the tab bar', async () => {
    const { w } = await mountView()
    await click(w, 'Known')
    await click(w, 'Flashcards')
    await click(w, 'Start practice')
    expect(chrome.studying).toBe(true)
    await w.get('button[aria-label="Close"]').trigger('click')
    await flushPromises()
    expect(chrome.studying).toBe(false)
    expect(button(w, 'Start practice')).toBeDefined()
  })

  it('the end screen keeps the tab bar hidden', async () => {
    const { w } = await mountView()
    await click(w, 'Known')
    await click(w, 'Flashcards')
    await click(w, 'Start practice')
    await click(w, 'Show word')
    await click(w, 'Knew it')
    expect(w.text()).toContain('✅ 1 correct')
    expect(chrome.studying).toBe(true)
    await click(w, 'Practice again')
    expect(chrome.studying).toBe(false)
  })

  it('runs a Known + Write round locally, repeating a wrong card once, then shows the tally', async () => {
    const before = JSON.parse(JSON.stringify(wordsState.words)) as typeof wordsState.words
    const { w, router } = await mountView()
    await click(w, 'Known')
    await click(w, 'Write')
    await click(w, 'Start practice')
    expect(w.find('input[aria-label="Your answer"]').exists()).toBe(true)
    expect(w.text()).toContain('meaning of reluctant')
    expect(w.text()).toContain('1 of 1')

    await click(w, 'Hint')
    await write(w, 'zzzz')
    expect(w.text()).toContain('The answer is "reluctant"')
    await click(w, 'Next')
    expect(w.text()).toContain('2 of 2')
    expect(w.text()).toContain('meaning of reluctant')

    await write(w, 'zzzz')
    await click(w, 'Next')
    expect(w.find('input[aria-label="Your answer"]').exists()).toBe(false)
    expect(w.text()).toContain('✅ 0 correct · ❌ 2 wrong')
    expect(w.text()).not.toContain('almost')

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(postAnswer).not.toHaveBeenCalled()
    expect(updateMeaning).not.toHaveBeenCalled()
    expect(wordsState.words).toEqual(before)

    await click(w, 'Done')
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('counts correct and almost answers in the tally', async () => {
    const { w } = await mountView()
    await click(w, 'Known')
    await click(w, 'Write')
    await click(w, 'Start practice')
    await write(w, 'reluctnt')
    expect(w.text()).toContain('Almost')
    await click(w, 'Next')
    expect(w.text()).toContain('✅ 0 correct · ❌ 0 wrong · 🟡 1 almost')
  })

  it('pins Next in a bottom bar outside the flipping card', async () => {
    const { w } = await mountView()
    await click(w, 'Known')
    await click(w, 'Write')
    await click(w, 'Start practice')
    await write(w, 'zzzz')
    const bar = w.get('.card-actions')
    expect(bar.element.closest('.flip')).toBeNull()
    expect(bar.get('button').text()).toBe('Next')
  })

  it('pins Knew it / Didn\'t in the bottom bar outside the flipping card', async () => {
    const { w } = await mountView()
    await click(w, 'Known')
    await click(w, 'Flashcards')
    await click(w, 'Start practice')
    await click(w, 'Show word')
    const bar = w.get('.card-actions')
    expect(bar.element.closest('.flip')).toBeNull()
    expect(bar.findAll('button').map((b) => b.text())).toEqual(['Knew it', "Didn't"])
  })

  it('labels the two rows and explains the current scope and mode', async () => {
    const { w } = await mountView()
    expect(w.text()).toContain('Which words')
    expect(w.text()).toContain('How')
    await click(w, 'Learning')
    await click(w, 'Choose')
    expect(w.get('[data-test="scope-hint"]').text()).toBe("Words you're still learning in Today · 2 to practise")
    expect(w.get('[data-test="mode-hint"]').text()).toBe('Pick the word from a few options')
    await click(w, 'Write')
    expect(w.get('[data-test="mode-hint"]').text()).toBe('Type the word yourself')
  })

  it('shows the empty-scope copy for a scope with no meanings', async () => {
    const { w } = await mountView()
    await click(w, 'Review')
    expect(w.text()).toContain('No words here yet')
    expect(button(w, 'Start practice')).toBeUndefined()
  })

  it('Practice again returns to setup with the same scope and mode selected', async () => {
    const { w } = await mountView()
    await click(w, 'Known')
    await click(w, 'Flashcards')
    await click(w, 'Start practice')
    await click(w, 'Show word')
    await click(w, 'Knew it')
    expect(w.text()).toContain('✅ 1 correct · ❌ 0 wrong')
    await click(w, 'Practice again')
    expect(button(w, 'Start practice')).toBeDefined()
    expect(button(w, 'Known')!.attributes('aria-pressed')).toBe('true')
    expect(button(w, 'All')!.attributes('aria-pressed')).toBe('false')
    expect(button(w, 'Flashcards')!.attributes('aria-pressed')).toBe('true')
    expect(button(w, 'Write')!.attributes('aria-pressed')).toBe('false')
  })

  it("counts Didn't as wrong and repeats the flashcard once", async () => {
    const { w } = await mountView()
    await click(w, 'Known')
    await click(w, 'Flashcards')
    await click(w, 'Start practice')
    await click(w, 'Show word')
    await click(w, "Didn't")
    expect(w.text()).toContain('2 of 2')
    await click(w, 'Show word')
    await click(w, 'Knew it')
    expect(w.text()).toContain('✅ 1 correct · ❌ 1 wrong')
  })

  it('remembers the selection in sessionStorage', async () => {
    const first = await mountView()
    await click(first.w, 'Learning')
    await click(first.w, 'Choose')
    first.w.unmount()
    const { w } = await mountView()
    expect(button(w, 'Learning')!.attributes('aria-pressed')).toBe('true')
    expect(button(w, 'Choose')!.attributes('aria-pressed')).toBe('true')
  })

  it('skips to the next card when the current word is removed from the store', async () => {
    const { w } = await mountView()
    await click(w, 'Learning')
    await click(w, 'Write')
    await click(w, 'Start practice')
    const shown = w.text().includes('meaning of eager') ? 'eager' : 'brave'
    const other = shown === 'eager' ? 'brave' : 'eager'
    wordsState.words = wordsState.words.filter((x) => x.text !== shown)
    await flushPromises()
    expect(w.text()).toContain(`meaning of ${other}`)
    expect(w.text()).toContain('2 of 2')
  })

  it('shows Loading… while words load, then lets the round start', async () => {
    wordsState.words = []
    wordsState.status = 'loading'
    const { w } = await mountView()
    expect(w.text()).toContain('Loading…')
    expect(w.text()).not.toContain('No words here yet')
    expect(button(w, 'Start practice')).toBeUndefined()
    wordsState.words = structuredClone(words)
    wordsState.status = 'ready'
    await flushPromises()
    await click(w, 'Write')
    await click(w, 'Start practice')
    expect(w.find('input[aria-label="Your answer"]').exists()).toBe(true)
  })

  it('shows an error with Retry that reloads the words', async () => {
    wordsState.words = []
    wordsState.status = 'error'
    vi.mocked(wordsApi.getBootstrap).mockReset()
    vi.mocked(wordsApi.getBootstrap).mockResolvedValue({ words, settings: { dailyLearning: 5, queueSize: 3, shuffleSession: false, varyPrompt: false } })
    const { w } = await mountView()
    expect(w.text()).toContain("Couldn't load your words.")
    expect(w.text()).not.toContain('No words here yet')
    expect(button(w, 'Start practice')).toBeUndefined()
    await click(w, 'Retry')
    expect(wordsApi.getBootstrap).toHaveBeenCalledTimes(1)
    expect(button(w, 'Start practice')).toBeDefined()
  })

  it('recomputes the empty-scope copy when words change', async () => {
    const { w } = await mountView()
    await click(w, 'Review')
    expect(w.text()).toContain('No words here yet')
    const [first, ...rest] = wordsState.words
    wordsState.words = [{ ...first, meanings: first.meanings.map((m) => ({ ...m, progress: { ...m.progress, stage: 'review' as const } })) }, ...rest]
    await flushPromises()
    expect(w.text()).not.toContain('No words here yet')
  })

  it('restores the prompted sentence and reveals the definition only after answering', async () => {
    wordsState.settings!.varyPrompt = true
    const m = wordsState.words[0].meanings[0]
    m.description = 'unwilling [неохочий]'
    m.examples = ['A reluctant smile.', 'She was Reluctant.']
    const { w } = await mountView(() => 0.6)
    await click(w, 'Known')
    await click(w, 'Write')
    await click(w, 'Start practice')
    expect(w.findComponent(WriteCard).props('previousPromptKind')).toBeUndefined()
    expect(w.text()).toContain('She was ______.')
    expect(w.text()).not.toContain('unwilling')
    expect(w.text()).not.toContain(m.examples[1])
    await write(w, 'reluctant')
    const back = w.get('.back').text()
    expect(back).toContain(m.description)
    expect(back).toContain(m.examples[1])
    expect(back).not.toContain(m.examples[0])
  })

  it('runs a Choose round locally: correct, then wrong', async () => {
    const before = JSON.parse(JSON.stringify(wordsState.words)) as typeof wordsState.words
    const { w } = await mountView()
    await click(w, 'Learning')
    await click(w, 'Choose')
    await click(w, 'Start practice')
    const target = () => (w.text().includes('meaning of eager') ? 'eager' : 'brave')
    const first = target()
    await w.findAll('button.option').find((b) => b.text() === first)!.trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="feedback"]').text()).toBe('✅ Correct')
    await click(w, 'Next')
    const second = target()
    expect(second).not.toBe(first)
    const mistake = w.findAll('button.option').find((b) => b.text() !== second)!
    await mistake.trigger('click')
    expect(w.get('.back').text()).toContain('Your answer was “' + mistake.text() + '”')
    await flushPromises()
    expect(w.get('[data-testid="feedback"]').text()).toBe(`The answer is "${second}"`)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(postAnswer).not.toHaveBeenCalled()
    expect(updateMeaning).not.toHaveBeenCalled()
    expect(wordsState.words).toEqual(before)
  })
})
