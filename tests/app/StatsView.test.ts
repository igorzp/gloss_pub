import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import StatsView from '../../src/app/views/StatsView.vue'
import { wordsState } from '../../src/app/store/words'
import { wordsApi } from '../../src/app/wordsApi'
import { getToday } from '../../src/app/sessionApi'
import { meaning, progress, word } from './fixtures'

vi.mock('../../src/app/sessionApi')
vi.mock('../../src/app/wordsApi')
enableAutoUnmount(afterEach)

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/stats', component: StatsView }, { path: '/:p(.*)*', component: { template: '<div/>' } }],
  })
  await router.push('/stats')
  await router.isReady()
  const w = mount(StatsView, { global: { plugins: [router] } })
  await flushPromises()
  return w
}

const missed = word(7, 'bank', [
  meaning({ id: 70, wordId: 7, description: 'money [argent] place', progress: progress({ stage: 'review', correctCount: 4, wrongCount: 2 }) }),
])
const fine = word(8, 'ok', [meaning({ id: 80, wordId: 8, progress: progress({ stage: 'known', correctCount: 6 }) })])

beforeEach(() => {
  vi.mocked(getToday).mockReset()
  vi.mocked(getToday).mockResolvedValue({ streak: 3 } as never)
  vi.mocked(wordsApi.getBootstrap).mockReset()
  wordsState.words = [missed, fine]
  wordsState.status = 'ready'
  wordsState.error = null
})

describe('StatsView', () => {
  it('shows streak, tiles, totals and most missed link', async () => {
    const w = await mountView()
    expect(w.text()).toContain('🔥 3-day streak')
    const tiles = w.findAll('[data-testid="tile"]').map((t) => t.text())
    expect(tiles).toEqual(['0New', '0Learning', '1Review', '1Known'])
    expect(w.text()).toContain('Answered in daily sessions: ✅ 10 · ❌ 2')
    const link = w.find('a[href="/words?open=7"]')
    expect(link.exists()).toBe(true)
    expect(link.text()).toContain('bank')
    expect(link.text()).toContain('money place')
    expect(link.text()).toContain('✗ 2 · ✓ 4')
  })

  it('shows an empty message when nothing is missed', async () => {
    wordsState.words = [fine]
    const w = await mountView()
    expect(w.text()).toContain('No misses yet.')
  })

  it('shows a dash and Retry when the streak fails, and retries', async () => {
    vi.mocked(getToday).mockRejectedValueOnce(new Error('x'))
    const w = await mountView()
    expect(w.text()).toContain('—')
    vi.mocked(getToday).mockResolvedValueOnce({ streak: 5 } as never)
    await w.findAll('button').find((b) => b.text() === 'Retry')!.trigger('click')
    await flushPromises()
    expect(w.text()).toContain('🔥 5-day streak')
  })

  it('keeps the streak Retry mounted as Retrying… while the retry runs', async () => {
    vi.mocked(getToday).mockRejectedValueOnce(new Error('x'))
    const w = await mountView()
    let release!: () => void
    vi.mocked(getToday).mockReturnValueOnce(new Promise((r) => { release = () => r({ streak: 5 } as never) }))
    await w.findAll('button').find((b) => b.text() === 'Retry')!.trigger('click')
    expect(w.text()).toContain('Retrying…')
    release()
    await flushPromises()
    expect(w.text()).toContain('🔥 5-day streak')
  })

  it('shows loading and error states for words', async () => {
    wordsState.status = 'loading'
    let w = await mountView()
    expect(w.text()).toContain('Loading…')
    wordsState.status = 'error'
    w = await mountView()
    expect(w.text()).toContain("Couldn't load your words.")
  })
})
