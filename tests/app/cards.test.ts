import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import CardPrompt from '../../src/app/components/cards/CardPrompt.vue'
import FlashCard from '../../src/app/components/cards/FlashCard.vue'
import ChooseCard from '../../src/app/components/cards/ChooseCard.vue'
import WriteCard from '../../src/app/components/cards/WriteCard.vue'
import SpeakButton from '../../src/app/components/cards/SpeakButton.vue'
import { meaning, word } from './fixtures'

const reluctantMeaning = meaning({
  id: 10,
  wordId: 1,
  partOfSpeech: 'adjective',
  description: 'unwilling [неохочий]',
  examples: ['She was reluctant to leave.'],
})
const target = word(1, 'reluctant', [reluctantMeaning])
const others = [
  word(2, 'eager', [meaning({ id: 20, wordId: 2, partOfSpeech: 'adjective' })]),
  word(3, 'brave', [meaning({ id: 30, wordId: 3, partOfSpeech: 'adjective' })]),
  word(4, 'table', [meaning({ id: 40, wordId: 4, partOfSpeech: 'noun' })]),
  word(5, 'run', [meaning({ id: 50, wordId: 5, partOfSpeech: 'verb' })]),
]
const words = [target, ...others]
const base = { meaning: reluctantMeaning, word: target, words }

function seeded() {
  let s = 7
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('CardPrompt', () => {
  it('hides hints behind a translation button and emits hint once', async () => {
    const w = mount(CardPrompt, { props: { meaning: reluctantMeaning, word: target, hideHints: true } })
    expect(w.text()).not.toContain('неохочий')
    expect(w.text()).toContain('She was ______ to leave.')
    const btn = w.get('button')
    expect(btn.text()).toBe('translation')
    await btn.trigger('click')
    expect(w.text()).toContain('неохочий')
    await w.get('button').trigger('click')
    expect(w.emitted('hint')).toHaveLength(1)
  })

  it('shows hints visibly when not hidden', () => {
    const w = mount(CardPrompt, { props: { meaning: reluctantMeaning, word: target, hideHints: false } })
    expect(w.text()).toContain('неохочий')
    expect(w.find('button').exists()).toBe(false)
  })
})

describe('FlashCard', () => {
  it('shows hint, flips, and emits done', async () => {
    vi.stubGlobal('speechSynthesis', {})
    const w = mount(FlashCard, { props: base })
    expect(w.text()).toContain('неохочий')
    expect(w.text()).not.toContain('reluctant')
    expect(w.find('[aria-label="Pronounce"]').exists()).toBe(false)
    await w.get('button').trigger('click')
    expect(w.text()).toContain('reluctant')
    expect(w.find('[aria-label="Pronounce"]').exists()).toBe(true)
    const knew = w.findAll('button').find((b) => b.text() === 'Knew it')!
    await knew.trigger('click')
    expect(w.emitted('done')).toEqual([[{ knew: true }]])
    const didnt = w.findAll('button').find((b) => b.text() === "Didn't")!
    await didnt.trigger('click')
    expect(w.emitted('done')).toEqual([[{ knew: true }], [{ knew: false }]])
  })
})

describe('FlashCard flip', () => {
  it('FlashCard flips to the word on Show word and still emits done', async () => {
    const w = mount(FlashCard, { props: base })
    expect(w.find('.back').exists()).toBe(false)
    await w.findAll('button').find((b) => b.text() === 'Show word')!.trigger('click')
    expect(w.find('.back').exists()).toBe(true)
    expect(w.get('.back').text()).toContain('reluctant')
    expect(w.get('.front').attributes('aria-hidden')).toBe('true')
    await w.findAll('button').find((b) => b.text() === "Didn't")!.trigger('click')
    expect(w.emitted('done')).toEqual([[{ knew: false }]])
  })
})

describe('ChooseCard', () => {
  const mk = () => mount(ChooseCard, { props: { ...base, rng: seeded() } })
  const optionButtons = (w: ReturnType<typeof mk>) => w.findAll('button.option')

  it('shows 4 distinct options including the target and emits correct', async () => {
    const w = mk()
    const opts = optionButtons(w)
    expect(opts).toHaveLength(4)
    const texts = opts.map((o) => o.text())
    expect(new Set(texts).size).toBe(4)
    expect(texts).toContain('reluctant')
    await opts[texts.indexOf('reluctant')].trigger('click')
    expect(w.emitted('answer')![0][0]).toEqual({
      mode: 'choose', chosenWordId: 1, usedHint: false, local: 'correct',
    })
    await opts[texts.indexOf('reluctant')].trigger('click')
    await opts[texts.indexOf('reluctant')].element.dispatchEvent(new Event('click'))
    expect(w.emitted('answer')).toHaveLength(1)
  })

  it('sets usedHint after tapping the translation chip', async () => {
    const w = mk()
    await w.findAll('button').find((b) => b.text() === 'translation')!.trigger('click')
    const opts = optionButtons(w)
    await opts[opts.map((o) => o.text()).indexOf('reluctant')].trigger('click')
    expect(w.emitted('answer')![0][0]).toMatchObject({ usedHint: true, local: 'correct' })
  })

  it('emits wrong for a distractor', async () => {
    const w = mk()
    const opts = optionButtons(w)
    const i = opts.findIndex((o) => o.text() !== 'reluctant')
    await opts[i].trigger('click')
    expect(w.emitted('answer')![0][0]).toMatchObject({ local: 'wrong' })
  })

  it('renders nothing and warns when options are unavailable', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const w = mount(ChooseCard, { props: { ...base, words: words.slice(0, 3) } })
    expect(w.find('button').exists()).toBe(false)
    expect(warn).toHaveBeenCalled()
  })
})

describe('WriteCard', () => {
  const mk = () => mount(WriteCard, { props: base })
  const submit = async (w: ReturnType<typeof mk>, value: string) => {
    await w.get('input').setValue(value)
    await w.get('form').trigger('submit')
  }

  it('emits correct and locks', async () => {
    const w = mk()
    await submit(w, 'Reluctant ')
    const e = w.emitted('answer')!
    expect(e).toHaveLength(1)
    expect(e[0][0]).toMatchObject({ mode: 'write', rawAnswer: 'Reluctant ', usedHint: false, local: { kind: 'correct' } })
    expect(w.get('input').attributes('readonly')).toBeDefined()
    await submit(w, 'again')
    expect(w.emitted('answer')).toHaveLength(1)
  })

  it('handles another word without emitting', async () => {
    const w = mk()
    await submit(w, 'eager')
    expect(w.text()).toContain("That's another word from your list. Which one is it?")
    expect(w.emitted('answer')).toBeUndefined()
    expect((w.get('input').element as HTMLInputElement).value).toBe('')
    await submit(w, 'reluctant')
    expect(w.emitted('answer')).toHaveLength(1)
  })

  it('reveals hints in order and marks usedHint', async () => {
    const w = mk()
    const hint = () => w.findAll('button').find((b) => b.text() === 'Hint')!
    await hint().trigger('click')
    expect(w.text()).toContain('r')
    expect(w.find('.hint-first').text()).toBe('r')
    await hint().trigger('click')
    expect(w.find('.hint-length').text()).toBe('r _ _ _ _ _ _ _ _')
    await hint().trigger('click')
    expect(w.text()).toContain('неохочий')
    expect(hint().attributes('disabled')).toBeDefined()
    await submit(w, 'reluctant')
    expect(w.emitted('answer')![0][0]).toMatchObject({ usedHint: true })
  })

  it('disables Hint after two when there is no translation', async () => {
    const m = meaning({ id: 10, wordId: 1, description: 'unwilling' })
    const w = mount(WriteCard, { props: { meaning: m, word: word(1, 'reluctant', [m]), words } })
    const hint = () => w.findAll('button').find((b) => b.text() === 'Hint')!
    await hint().trigger('click')
    await hint().trigger('click')
    expect(hint().attributes('disabled')).toBeDefined()
  })

  it('counts the prompt translation chip as a hint', async () => {
    const w = mk()
    await w.findAll('button').find((b) => b.text() === 'translation')!.trigger('click')
    await submit(w, 'reluctant')
    expect(w.emitted('answer')![0][0]).toMatchObject({ usedHint: true })
  })

  it('does not submit empty input and sets input attributes', async () => {
    const w = mk()
    const input = w.get('input')
    expect(input.attributes('autocapitalize')).toBe('off')
    expect(input.attributes('autocorrect')).toBe('off')
    expect(input.attributes('spellcheck')).toBe('false')
    expect(input.attributes('enterkeyhint')).toBe('done')
    expect(input.attributes('maxlength')).toBe('200')
    expect(input.attributes('autocomplete')).toBe('off')
    await w.get('form').trigger('submit')
    await submit(w, '   ')
    expect(w.emitted('answer')).toBeUndefined()
  })
})

describe('SpeakButton', () => {
  it('speaks on click', async () => {
    const synth = {
      getVoices: () => [], cancel: vi.fn(), speak: vi.fn(),
    }
    vi.stubGlobal('speechSynthesis', synth)
    const w = mount(SpeakButton, { props: { text: 'reluctant' } })
    const btn = w.get('button')
    expect(btn.attributes('aria-label')).toBe('Pronounce')
    await btn.trigger('click')
    expect(synth.speak).toHaveBeenCalledTimes(1)
  })

  it('renders nothing without speechSynthesis', () => {
    vi.stubGlobal('speechSynthesis', undefined)
    const w = mount(SpeakButton, { props: { text: 'x' } })
    expect(w.find('button').exists()).toBe(false)
  })
})
