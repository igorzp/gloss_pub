import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import SettingsView from '../../src/app/views/SettingsView.vue'
import { wordsState } from '../../src/app/store/words'
import { ApiError, apiFetch } from '../../src/app/api'
import { updateSettings } from '../../src/app/settingsApi'
import { speak } from '../../src/app/speech'

vi.mock('../../src/app/settingsApi')
vi.mock('../../src/app/speech', () => ({ speak: vi.fn() }))
vi.mock('../../src/app/wordsApi')
vi.mock('../../src/app/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/app/api')>()
  return { ...actual, apiFetch: vi.fn() }
})
enableAutoUnmount(afterEach)

const DAILY = 'Learning cards per day must be a whole number from 1 to 50'
const QUEUE = 'Learning queue size must be a whole number from 1 to 100'

const voice = (name: string, lang: string) => ({ name, lang, voiceURI: `uri-${name}` })
let voices: ReturnType<typeof voice>[]
let synth: EventTarget & { getVoices: () => typeof voices }
let store: Record<string, string>

beforeEach(() => {
  voices = []
  synth = Object.assign(new EventTarget(), { getVoices: () => voices })
  vi.stubGlobal('speechSynthesis', synth)
  store = {}
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, val: string) => { store[k] = val },
      removeItem: (k: string) => { delete store[k] },
    },
  })
  wordsState.words = []
  wordsState.settings = { dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: false }
  wordsState.status = 'ready'
  wordsState.error = null
  vi.mocked(updateSettings).mockReset()
  vi.mocked(speak).mockReset()
  vi.mocked(apiFetch).mockReset()
  vi.mocked(apiFetch).mockResolvedValue({ ok: true, version: 'abc123' })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function mountView() {
  const w = mount(SettingsView)
  await flushPromises()
  return w
}
const daily = (w: Awaited<ReturnType<typeof mountView>>) => w.get('input[name="dailyLearning"]')
const queue = (w: Awaited<ReturnType<typeof mountView>>) => w.get('input[name="queueSize"]')

describe('SettingsView', () => {
  it('prefills the numbers and shows the version', async () => {
    const w = await mountView()
    expect((daily(w).element as HTMLInputElement).value).toBe('10')
    expect((queue(w).element as HTMLInputElement).value).toBe('15')
    expect(w.text()).toContain('Changes apply from the next session.')
    expect(w.text()).toContain('version abc123')
  })

  it('hides the version when health fails', async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error('down'))
    const w = await mountView()
    expect(w.text()).not.toContain('version')
  })

  it.each(['0', '2.5', ''])('rejects %j for daily learning without calling the API', async (value) => {
    const w = await mountView()
    await daily(w).setValue(value)
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain(DAILY)
    expect(w.text()).not.toContain(QUEUE)
    expect(updateSettings).not.toHaveBeenCalled()
  })

  it('prefills the variety switches', async () => {
    wordsState.settings = { dailyLearning: 10, queueSize: 15, shuffleSession: true, varyPrompt: false }
    const w = await mountView()
    expect((w.get('input[name="shuffleSession"]').element as HTMLInputElement).checked).toBe(true)
    expect((w.get('input[name="varyPrompt"]').element as HTMLInputElement).checked).toBe(false)
    expect(w.get('label:has(input[name="shuffleSession"])').text()).toContain('Shuffle the daily session')
    expect(w.get('label:has(input[name="varyPrompt"])').text()).toContain('Vary the card prompt')
  })

  it('saves the switches with the numbers', async () => {
    wordsState.settings = { dailyLearning: 10, queueSize: 15, shuffleSession: true, varyPrompt: false }
    const next = { dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: true }
    vi.mocked(updateSettings).mockResolvedValue({ settings: next })
    const w = await mountView()
    await w.get('input[name="shuffleSession"]').setValue(false)
    await w.get('input[name="varyPrompt"]').setValue(true)
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(updateSettings).toHaveBeenCalledWith(next)
    expect(wordsState.settings).toEqual(next)
  })

  it('toggling a switch hides Saved', async () => {
    vi.mocked(updateSettings).mockResolvedValue({ settings: { dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: false } })
    const w = await mountView()
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('Saved')
    await w.get('input[name="varyPrompt"]').setValue(true)
    expect(w.text()).not.toContain('Saved')
  })

  it('rejects an out-of-range queue size', async () => {
    const w = await mountView()
    await queue(w).setValue('101')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain(QUEUE)
    expect(updateSettings).not.toHaveBeenCalled()
  })

  it('saves valid values, updates the store and shows Saved', async () => {
    vi.mocked(updateSettings).mockResolvedValue({ settings: { dailyLearning: 5, queueSize: 8, shuffleSession: false, varyPrompt: false } })
    const w = await mountView()
    await daily(w).setValue('5')
    await queue(w).setValue('8')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(updateSettings).toHaveBeenCalledWith({ dailyLearning: 5, queueSize: 8, shuffleSession: false, varyPrompt: false })
    expect(wordsState.settings).toEqual({ dailyLearning: 5, queueSize: 8, shuffleSession: false, varyPrompt: false })
    expect(w.text()).toContain('Saved')
  })

  it('shows API validation issues inline', async () => {
    vi.mocked(updateSettings).mockRejectedValue(
      new ApiError('http', 400, { error: 'validation', issues: [{ path: 'queueSize', message: 'too big' }] }),
    )
    const w = await mountView()
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('too big')
    expect(w.text()).not.toContain('Saved')
  })

  it('shows Couldn\'t save on other errors', async () => {
    vi.mocked(updateSettings).mockRejectedValue(new ApiError('network'))
    const w = await mountView()
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain("Couldn't save — check your connection")
  })

  it('shows plain Couldn\'t save on a server error', async () => {
    vi.mocked(updateSettings).mockRejectedValue(new ApiError('http', 500))
    const w = await mountView()
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain("Couldn't save")
    expect(w.text()).not.toContain('check your connection')
  })

  it('+ raises Learning cards per day and Save sends it', async () => {
    vi.mocked(updateSettings).mockResolvedValue({ settings: { dailyLearning: 11, queueSize: 15, shuffleSession: false, varyPrompt: false } })
    const w = await mountView()
    await w.get('button[aria-label="Increase Learning cards per day"]').trigger('click')
    expect((daily(w).element as HTMLInputElement).value).toBe('11')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(updateSettings).toHaveBeenCalledWith({ dailyLearning: 11, queueSize: 15, shuffleSession: false, varyPrompt: false })
  })

  it('stepper clicks clear Saved', async () => {
    vi.mocked(updateSettings).mockResolvedValue({ settings: { dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: false } })
    const w = await mountView()
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('Saved')
    await w.get('button[aria-label="Decrease Learning queue size"]').trigger('click')
    expect(w.text()).not.toContain('Saved')
  })

  it('− is disabled at 1 and + at 50', async () => {
    const w = await mountView()
    await daily(w).setValue('1')
    expect(w.get('button[aria-label="Decrease Learning cards per day"]').attributes('disabled')).toBeDefined()
    await daily(w).setValue('50')
    expect(w.get('button[aria-label="Increase Learning cards per day"]').attributes('disabled')).toBeDefined()
    expect(w.get('button[aria-label="Decrease Learning cards per day"]').attributes('disabled')).toBeUndefined()
  })

  it('Save shows Saving… while the request runs', async () => {
    let done!: (v: { settings: { dailyLearning: number; queueSize: number; shuffleSession: boolean; varyPrompt: boolean } }) => void
    vi.mocked(updateSettings).mockReturnValue(new Promise((r) => { done = r }))
    const w = await mountView()
    await w.get('form').trigger('submit')
    const save = w.get('button[type="submit"]')
    expect(save.text()).toContain('Saving…')
    expect(save.attributes('aria-busy')).toBe('true')
    done({ settings: { dailyLearning: 10, queueSize: 15, shuffleSession: false, varyPrompt: false } })
    await flushPromises()
    expect(w.get('button[type="submit"]').text()).toBe('Save')
  })

  it('shows Loading… while words load and a retry on failure', async () => {
    wordsState.settings = null
    wordsState.status = 'loading'
    let w = await mountView()
    expect(w.text()).toContain('Loading…')
    expect(w.text()).toContain('Test voice')
    wordsState.status = 'error'
    await flushPromises()
    expect(w.text()).toContain("Couldn't load your words.")
    expect(w.findAll('button').some((b) => b.text() === 'Retry')).toBe(true)
  })

  it('lists voices after voiceschanged and stores the selection', async () => {
    const w = await mountView()
    expect(w.findAll('select option').map((o) => o.text())).toEqual(['Device default'])
    voices = [voice('Samantha', 'en-US'), voice('Daniel', 'en-GB')]
    synth.dispatchEvent(new Event('voiceschanged'))
    await flushPromises()
    expect(w.findAll('select option').map((o) => o.text())).toEqual(['Device default', 'Daniel (en-GB)', 'Samantha (en-US)'])
    await w.get('select').setValue('uri-Daniel')
    expect(store['gloss:voice']).toBe('uri-Daniel')
    await w.get('select').setValue('')
    expect('gloss:voice' in store).toBe(false)
  })

  describe('voices that load without an event (iOS)', () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }) })
    afterEach(() => { vi.useRealTimers() })
    const options = (w: Awaited<ReturnType<typeof mountView>>) => w.findAll('select option').map((o) => o.text())

    it('re-reads the voices 500ms after mount', async () => {
      const w = await mountView()
      expect(options(w)).toEqual(['Device default'])
      voices = [voice('Samantha', 'en-US')]
      await vi.advanceTimersByTimeAsync(500)
      expect(options(w)).toEqual(['Device default', 'Samantha (en-US)'])
    })

    it('re-reads the voices on focus and pointerdown', async () => {
      const w = await mountView()
      voices = [voice('Samantha', 'en-US')]
      await w.get('select').trigger('focus')
      expect(options(w)).toEqual(['Device default', 'Samantha (en-US)'])
      voices = [voice('Samantha', 'en-US'), voice('Daniel', 'en-GB')]
      await w.get('select').trigger('pointerdown')
      expect(options(w)).toHaveLength(3)
    })

    it('clears the timeout on unmount', async () => {
      const w = await mountView()
      w.unmount()
      expect(vi.getTimerCount()).toBe(0)
    })
  })

  it('shows Device default for an unknown stored URI but keeps it', async () => {
    store['gloss:voice'] = 'uri-gone'
    voices = [voice('Daniel', 'en-GB')]
    const w = await mountView()
    expect((w.get('select').element as HTMLSelectElement).value).toBe('')
    expect(store['gloss:voice']).toBe('uri-gone')
  })

  it('selects the stored voice when present', async () => {
    store['gloss:voice'] = 'uri-Daniel'
    voices = [voice('Daniel', 'en-GB')]
    const w = await mountView()
    expect((w.get('select').element as HTMLSelectElement).value).toBe('uri-Daniel')
  })

  it('Test voice speaks once', async () => {
    const w = await mountView()
    await w.findAll('button').find((b) => b.text() === 'Test voice')!.trigger('click')
    expect(speak).toHaveBeenCalledTimes(1)
    expect(speak).toHaveBeenCalledWith('Hello, this is Gloss')
  })

  it('shows the unavailable copy without speech', async () => {
    vi.stubGlobal('speechSynthesis', undefined)
    const w = await mountView()
    expect(w.text()).toContain("Speech isn't available on this device.")
    expect(w.find('select').exists()).toBe(false)
  })
})
