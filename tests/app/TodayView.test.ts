import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import TodayView from '../../src/app/views/TodayView.vue'
import { wordsState } from '../../src/app/store/words'
import { getToday, startToday } from '../../src/app/sessionApi'
import type { TodayItem, TodayResponse } from '../../src/shared/api'
import { meaning, progress, word } from './fixtures'

vi.mock('../../src/app/sessionApi')
enableAutoUnmount(afterEach)

const learning = progress({ stage: 'learning', level: 1 })
const words = [1, 2, 3, 4, 5].map((id) =>
  word(id, `word${id}`, [meaning({ id: id * 10, wordId: id, progress: learning })]),
)

function today(over: Partial<TodayResponse> = {}): TodayResponse {
  return { date: '2026-10-17', items: null, preview: { reviews: 0, learning: 0 }, streak: 0, completed: false, ...over }
}
function item(position: number, over: Partial<TodayItem> = {}): TodayItem {
  return { position, meaningId: position * 10, wordId: position, kind: 'learning', mode: 'choose', answered: false, ...over }
}

async function mountView(rng: () => number = () => 0) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: TodayView },
      { path: '/session', component: { template: '<div>session</div>' } },
    ],
  })
  await router.push('/')
  await router.isReady()
  const w = mount(TodayView, { props: { rng }, global: { plugins: [router] } })
  await flushPromises()
  return { w, router }
}

function button(w: ReturnType<typeof mount>, label: string) {
  return w.findAll('button').find((b) => b.text() === label)
}

beforeEach(() => {
  vi.mocked(getToday).mockReset()
  vi.mocked(startToday).mockReset()
  wordsState.words = words
  wordsState.status = 'ready'
  wordsState.error = null
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('TodayView', () => {
  it('shows streak, preview counts and Start, which starts and opens the session', async () => {
    vi.mocked(getToday).mockResolvedValue(today({ preview: { reviews: 2, learning: 3 }, streak: 4 }))
    vi.mocked(startToday).mockResolvedValue(today({ items: [item(1), item(2)] }))
    const { w, router } = await mountView()
    expect(w.text()).toContain('🔥 4-day streak')
    expect(w.text()).toContain('2 reviews · 3 learning')
    expect(w.text()).not.toContain('version')
    const start = button(w, 'Start')
    expect(start).toBeDefined()
    await start!.trigger('click')
    await flushPromises()
    expect(startToday).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/session')
  })

  it('shows Done after Start returns an empty plan', async () => {
    vi.mocked(getToday).mockResolvedValue(today())
    vi.mocked(startToday).mockResolvedValue(today({ items: [] }))
    const { w, router } = await mountView()
    expect(w.text()).not.toContain('streak')
    await button(w, 'Start')!.trigger('click')
    await flushPromises()
    expect(w.text()).toContain('Done for today 🎉')
    expect(w.text()).not.toContain('reviews ·')
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('shows Resume with the number of unanswered items', async () => {
    vi.mocked(getToday).mockResolvedValue(
      today({ items: [item(1, { answered: true }), item(2, { kind: 'review' }), item(3), item(4, { kind: 'intro' })] }),
    )
    const { w, router } = await mountView()
    expect(w.text()).toContain('1 reviews · 2 learning')
    const resume = button(w, 'Resume (3 left)')
    expect(resume).toBeDefined()
    await resume!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/session')
  })

  it('shows Done for a completed day', async () => {
    vi.mocked(getToday).mockResolvedValue(today({ items: [item(1, { answered: true })], completed: true }))
    const { w } = await mountView()
    expect(w.text()).toContain('Done for today 🎉')
    expect(w.text()).not.toContain('reviews ·')
    expect(button(w, 'Start')).toBeUndefined()
  })

  it('shows Start for a completed day with no plan yet and something to study', async () => {
    vi.mocked(getToday).mockResolvedValue(today({ completed: true, items: null, preview: { reviews: 0, learning: 2 } }))
    const { w } = await mountView()
    expect(button(w, 'Start')).toBeDefined()
    expect(w.text()).toContain('0 reviews · 2 learning')
    expect(w.text()).not.toContain('Done for today')
  })

  it('shows Resume for a completed day that still has an unanswered item', async () => {
    vi.mocked(getToday).mockResolvedValue(
      today({ completed: true, items: [item(1, { answered: true }), item(2)] }),
    )
    const { w } = await mountView()
    expect(button(w, 'Resume (1 left)')).toBeDefined()
    expect(w.text()).not.toContain('Done for today')
  })

  it('shows Done for a completed day with no plan and nothing to study', async () => {
    vi.mocked(getToday).mockResolvedValue(today({ completed: true, items: null }))
    const { w } = await mountView()
    expect(w.text()).toContain('Done for today 🎉')
    expect(button(w, 'Start')).toBeUndefined()
  })

  it('refetches when visible again', async () => {
    vi.mocked(getToday).mockResolvedValue(today())
    const { w } = await mountView()
    expect(getToday).toHaveBeenCalledTimes(1)
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(getToday).toHaveBeenCalledTimes(2)
  })

  it('shows no progress bar before Start', async () => {
    vi.mocked(getToday).mockResolvedValue(today({ preview: { reviews: 2, learning: 3 } }))
    const { w } = await mountView()
    expect(w.find('[role="progressbar"]').exists()).toBe(false)
  })

  it('shows the progress bar with "4 of 12 done" while resuming', async () => {
    const items = Array.from({ length: 12 }, (_, i) => item(i + 1, { answered: i < 4 }))
    vi.mocked(getToday).mockResolvedValue(today({ items }))
    const { w } = await mountView()
    const bar = w.get('[role="progressbar"]')
    expect(bar.attributes('aria-label')).toBe('4 of 12 done')
    expect(bar.attributes('aria-valuenow')).toBe('4')
    expect(bar.attributes('aria-valuemin')).toBe('0')
    expect(bar.attributes('aria-valuemax')).toBe('12')
  })

  it('shows a full bar when done', async () => {
    vi.mocked(getToday).mockResolvedValue(
      today({ items: [item(1, { answered: true }), item(2, { answered: true })], completed: true }),
    )
    const { w } = await mountView()
    const bar = w.get('[role="progressbar"]')
    expect(bar.attributes('aria-label')).toBe('2 of 2 done')
    expect(bar.attributes('aria-valuenow')).toBe(bar.attributes('aria-valuemax'))
  })

  it('hides the bar for a finished day with an empty plan', async () => {
    vi.mocked(getToday).mockResolvedValue(today({ items: [], completed: true }))
    const { w } = await mountView()
    expect(w.text()).toContain('Done for today')
    expect(w.find('[role="progressbar"]').exists()).toBe(false)
  })

  it('Start tapped three times calls startToday once and shows Starting…', async () => {
    vi.mocked(getToday).mockResolvedValue(today({ preview: { reviews: 1, learning: 1 } }))
    let release!: (t: TodayResponse) => void
    vi.mocked(startToday).mockReturnValue(new Promise<TodayResponse>((r) => (release = r)))
    const { w } = await mountView()
    const start = button(w, 'Start')!
    await start.trigger('click')
    await start.trigger('click')
    await start.trigger('click')
    expect(startToday).toHaveBeenCalledTimes(1)
    expect(button(w, 'Starting…')).toBeDefined()
    release(today({ items: [item(1), item(2)] }))
    await flushPromises()
  })
  it('shows "N of M done" text while resuming', async () => {
    const items = Array.from({ length: 12 }, (_, i) => item(i + 1, { answered: i < 4 }))
    vi.mocked(getToday).mockResolvedValue(today({ items }))
    const { w } = await mountView()
    expect(w.get('[data-test="answered"]').text()).toBe('4 of 12 done')
  })

  it('shows how many were answered when done', async () => {
    vi.mocked(getToday).mockResolvedValue(
      today({ items: [item(1, { answered: true }), item(2, { answered: true })], completed: true }),
    )
    const { w } = await mountView()
    expect(w.get('[data-test="answered"]').text()).toBe('2 answered today')
  })

  it('shows no answered line before Start or for an empty finished plan', async () => {
    vi.mocked(getToday).mockResolvedValue(today({ preview: { reviews: 2, learning: 3 } }))
    const { w } = await mountView()
    expect(w.find('[data-test="answered"]').exists()).toBe(false)
    vi.mocked(getToday).mockResolvedValue(today({ items: [], completed: true }))
    const second = await mountView()
    expect(second.w.find('[data-test="answered"]').exists()).toBe(false)
  })

  describe('From your list', () => {
    beforeEach(() => vi.mocked(getToday).mockResolvedValue(today()))

    it('shows a met word with its meaning hidden until tapped', async () => {
      wordsState.words = [
        word(1, 'fresh', [meaning({ id: 10, wordId: 1, progress: progress() })]),
        word(2, 'eager', [meaning({ id: 20, wordId: 2, description: 'keen [жадібний]', examples: ['She was eager to go.'], progress: learning })]),
      ]
      const { w } = await mountView()
      const card = w.get('[data-test="random-word"]')
      expect(card.text()).toContain('From your list')
      expect(card.text()).toContain('eager')
      expect(card.text()).not.toContain('keen')
      await card.findAll('button').find((b) => b.text() === 'Show meaning')!.trigger('click')
      expect(card.text()).toContain('keen [жадібний]')
      expect(card.text()).toContain('She was eager to go.')
      expect(card.findAll('button').some((b) => b.text() === 'Show meaning')).toBe(false)
    })

    it('never picks a word that has not been introduced yet', async () => {
      wordsState.words = [
        word(1, 'fresh', [meaning({ id: 10, wordId: 1, progress: progress() })]),
        word(2, 'known1', [meaning({ id: 20, wordId: 2, progress: progress({ stage: 'known' }) })]),
      ]
      const { w } = await mountView(() => 0.99)
      expect(w.get('[data-test="random-word"]').text()).toContain('known1')
      const first = await mountView(() => 0)
      expect(first.w.get('[data-test="random-word"]').text()).toContain('known1')
    })

    it('is hidden when no word has been met yet', async () => {
      wordsState.words = [word(1, 'fresh', [meaning({ id: 10, wordId: 1, progress: progress() })])]
      const { w } = await mountView()
      expect(w.find('[data-test="random-word"]').exists()).toBe(false)
    })

    it('picks once words finish loading', async () => {
      wordsState.words = []
      wordsState.status = 'loading'
      const { w } = await mountView()
      expect(w.find('[data-test="random-word"]').exists()).toBe(false)
      wordsState.words = words
      wordsState.status = 'ready'
      await flushPromises()
      expect(w.get('[data-test="random-word"]').text()).toContain('word1')
    })
  })
})
