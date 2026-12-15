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
  it('shows hint, flips to the word on Show word and emits shown', async () => {
    vi.stubGlobal('speechSynthesis', {})
    const w = mount(FlashCard, { props: base })
    expect(w.text()).toContain('неохочий')
    expect(w.text()).not.toContain('reluctant')
    expect(w.find('[aria-label="Pronounce"]').exists()).toBe(false)
    await w.get('button').trigger('click')
    expect(w.text()).toContain('reluctant')
    expect(w.find('[aria-label="Pronounce"]').exists()).toBe(true)
    expect(w.emitted('shown')).toEqual([[]])
  })
})

describe('FlashCard flip', () => {
  it('FlashCard flips to the word on Show word and leaves Knew it / Didn\'t to the view', async () => {
    const w = mount(FlashCard, { props: base })
    expect(w.find('.back').exists()).toBe(false)
    await w.findAll('button').find((b) => b.text() === 'Show word')!.trigger('click')
    expect(w.find('.back').exists()).toBe(true)
    expect(w.get('.back').text()).toContain('reluctant')
    expect(w.get('.front').attributes('aria-hidden')).toBe('true')
    expect(w.findAll('button').map((b) => b.text())).not.toContain('Knew it')
    expect(w.findAll('button').map((b) => b.text())).not.toContain("Didn't")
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
      mode: 'choose', chosenWordId: 1, promptKind: 'description', example: reluctantMeaning.examples[0], usedHint: false, local: 'correct',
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

  it('grows one hint line, adds the translation and marks usedHint', async () => {
    const w = mk()
    const hint = () => w.get('.hint-btn')
    expect(hint().text()).toBe('Hint')
    expect(w.find('.hint-word').exists()).toBe(false)
    await hint().trigger('click')
    expect(w.get('.hint-word').text()).toBe('Starts with r')
    expect(hint().text()).toBe('Hint 1/3')
    await hint().trigger('click')
    expect(w.findAll('.hint-word')).toHaveLength(1)
    expect(w.get('.hint-word').text()).toBe('r _ _ _ _ _ _ _ _ · 9 letters')
    expect(hint().text()).toBe('Hint 2/3')
    await hint().trigger('click')
    expect(w.get('.hint-translation').text()).toBe('Translation: неохочий')
    expect(hint().text()).toBe('Hint 3/3')
    expect(hint().attributes('disabled')).toBeDefined()
    await submit(w, 'reluctant')
    expect(w.emitted('answer')![0][0]).toMatchObject({ usedHint: true })
  })

  it('disables Hint after two when there is no translation', async () => {
    const m = meaning({ id: 10, wordId: 1, description: 'unwilling' })
    const w = mount(WriteCard, { props: { meaning: m, word: word(1, 'reluctant', [m]), words } })
    const hint = () => w.get('.hint-btn')
    await hint().trigger('click')
    await hint().trigger('click')
    expect(hint().text()).toBe('Hint 2/2')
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

  it("switches the main button between I don't know and Check", async () => {
    const w = mk()
    const main = () => w.get('.check-btn')
    expect(main().text()).toBe("I don't know")
    expect(main().attributes('disabled')).toBeUndefined()
    await w.get('input').setValue('rel')
    expect(main().text()).toBe('Check')
    await w.get('input').setValue('  ')
    expect(main().text()).toBe("I don't know")
  })

  it("gives up as wrong on I don't know and locks", async () => {
    const w = mk()
    await w.get('.check-btn').trigger('click')
    const e = w.emitted('answer')!
    expect(e).toHaveLength(1)
    expect(e[0][0]).toMatchObject({ mode: 'write', promptKind: 'description', example: reluctantMeaning.examples[0], rawAnswer: '', usedHint: false, local: { kind: 'wrong', expected: 'reluctant' } })
    expect(w.get('input').attributes('readonly')).toBeDefined()
    expect(w.get('.check-btn').attributes('disabled')).toBeDefined()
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

describe('varied prompt', () => {
  const asDescription = () => 0
  const asExample = () => 0.5
  const asTranslation = () => 0.99

  it('CardPrompt example variant shows only that example', () => {
    const w = mount(CardPrompt, {
      props: { meaning: reluctantMeaning, word: target, hideHints: true, variant: { kind: 'example', exampleIndex: 0, text: 'She was ______ to leave.' } },
    })
    expect(w.text()).toContain('She was ______ to leave.')
    expect(w.text()).not.toContain('unwilling')
    expect(w.text()).not.toContain('reluctant')
    expect(w.find('button').exists()).toBe(false)
  })

  it('CardPrompt translation variant shows the hint as plain text', () => {
    const w = mount(CardPrompt, {
      props: { meaning: reluctantMeaning, word: target, hideHints: true, variant: { kind: 'translation', hints: ['неохочий', 'небажаючий'] } },
    })
    expect(w.get('.translation-prompt').text()).toBe('неохочий, небажаючий')
    expect(w.find('.chip').exists()).toBe(false)
    expect(w.text()).not.toContain('unwilling')
    expect(w.text()).not.toContain('______')
    expect(w.emitted('hint')).toBeUndefined()
  })

  it('CardPrompt keeps the full description card by default', () => {
    const w = mount(CardPrompt, { props: { meaning: reluctantMeaning, word: target, hideHints: true } })
    expect(w.text()).toContain('unwilling')
    expect(w.text()).toContain('She was ______ to leave.')
  })

  it('emits the original sentence only on submission', async () => {
    const m = meaning({ examples: ['I run.', 'I RAN.'], alsoAccept: ['ran'] })
    const runner = word(1, 'run', [m])
    const props = { meaning: m, word: runner, words: [runner, ...others.slice(0, 3)], varyPrompt: true, rng: () => 0.8 }
    const choose = mount(ChooseCard, { props })
    const write = mount(WriteCard, { props })
    for (const card of [choose, write]) {
      expect(card.get('.example-prompt').text()).toBe('I ______.')
      expect(card.text()).not.toContain('I RAN.')
      expect(card.emitted('answer')).toBeUndefined()
    }
    await choose.get('button.option').trigger('click')
    await write.get('input').setValue('run')
    await write.get('form').trigger('submit')
    for (const card of [choose, write]) {
      expect(card.emitted('answer')![0][0]).toMatchObject({ promptKind: 'example', example: 'I RAN.' })
    }
  })

  it('emits null when there is no example', async () => {
    const w = mount(WriteCard, { props: { ...base, meaning: meaning() } })
    await w.get('.check-btn').trigger('click')
    expect(w.emitted('answer')![0][0]).toMatchObject({ example: null })
  })

  it('WriteCard translation prompt offers two hints and counts a correct answer', async () => {
    const w = mount(WriteCard, { props: { ...base, varyPrompt: true, rng: asTranslation } })
    expect(w.get('.translation-prompt').text()).toBe('неохочий')
    await w.get('input').setValue('reluctant')
    await w.get('form').trigger('submit')
    expect(w.emitted('answer')![0][0]).toMatchObject({ promptKind: 'translation', example: reluctantMeaning.examples[0], usedHint: false, local: { kind: 'correct' } })

    const h = mount(WriteCard, { props: { ...base, varyPrompt: true, rng: asTranslation } })
    const hint = () => h.get('.hint-btn')
    await hint().trigger('click')
    await hint().trigger('click')
    expect(hint().text()).toBe('Hint 2/2')
    expect(hint().attributes('disabled')).toBeDefined()
    expect(h.find('.hint-translation').exists()).toBe(false)
  })

  it('WriteCard picks with the given rng', () => {
    const d = mount(WriteCard, { props: { ...base, varyPrompt: true, rng: asDescription } })
    expect(d.text()).toContain('unwilling')
    const e = mount(WriteCard, { props: { ...base, varyPrompt: true, rng: asExample } })
    expect(e.text()).not.toContain('unwilling')
    expect(e.text()).toContain('She was ______ to leave.')
  })

  it('WriteCard without varyPrompt keeps the description', () => {
    const w = mount(WriteCard, { props: { ...base, rng: asTranslation } })
    expect(w.text()).toContain('unwilling')
    expect(w.find('.translation-prompt').exists()).toBe(false)
  })

  it('ChooseCard varyPrompt false keeps the description', () => {
    const w = mount(ChooseCard, { props: { ...base, rng: seeded(), varyPrompt: false } })
    expect(w.text()).toContain('unwilling')
    expect(w.text()).toContain('She was ______ to leave.')
  })

  it('ChooseCard never shows a translation another word shares', () => {
    const loath = word(6, 'loath', [meaning({ id: 60, wordId: 6, partOfSpeech: 'adjective', description: 'not willing [неохочий]' })])
    const w = mount(ChooseCard, { props: { ...base, words: [...words, loath], rng: asTranslation, varyPrompt: true } })
    expect(w.find('.translation-prompt').exists()).toBe(false)
  })

  it('ChooseCard shows the translation prompt and counts the answer', async () => {
    const w = mount(ChooseCard, { props: { ...base, rng: asTranslation, varyPrompt: true } })
    expect(w.get('.translation-prompt').text()).toBe('неохочий')
    expect(w.text()).not.toContain('unwilling')
    const right = w.findAll('button').find((b) => b.text() === 'reluctant')!
    await right.trigger('click')
    expect(w.emitted('answer')![0][0]).toMatchObject({ usedHint: false, local: 'correct' })
  })
})
