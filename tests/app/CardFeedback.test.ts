import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CardFeedback from '../../src/app/components/cards/CardFeedback.vue'
import { meaning, word } from './fixtures'

const w = word(1, 'reluctant', [meaning({ id: 10, wordId: 1 })])
const base = { result: 'correct' as const, usedHint: false, almostForm: null, word: w, note: null }

describe('CardFeedback', () => {
  it('shows the almost form', () => {
    const c = mount(CardFeedback, { props: { ...base, result: 'almost', almostForm: 'reluctantly' } })
    expect(c.get('[data-testid="feedback"]').text()).toBe(`Almost — it's spelled "reluctantly"`)
  })

  it('falls back to the word text for almost and shows the answer for wrong', () => {
    const a = mount(CardFeedback, { props: { ...base, result: 'almost' } })
    expect(a.get('[data-testid="feedback"]').text()).toBe(`Almost — it's spelled "reluctant"`)
    const x = mount(CardFeedback, { props: { ...base, result: 'wrong' } })
    expect(x.get('[data-testid="feedback"]').text()).toBe('The answer is "reluctant"')
  })

  it('shows the hint-used line, or plain Correct without the hint note', () => {
    const c = mount(CardFeedback, { props: { ...base, usedHint: true } })
    expect(c.get('[data-testid="feedback"]').text()).toBe('✅ Correct (hint used — not counted)')
    const p = mount(CardFeedback, { props: { ...base, usedHint: true, showHintNote: false } })
    expect(p.get('[data-testid="feedback"]').text()).toBe('✅ Correct')
  })

  it('renders the word, the note and the slot', () => {
    const c = mount(CardFeedback, { props: { ...base, note: 'reluctant: 1 of 2 meanings' }, slots: { default: '<button>Next</button>' } })
    expect(c.get('strong').text()).toBe('reluctant')
    expect(c.text()).toContain('reluctant: 1 of 2 meanings')
    expect(c.get('button').text()).toBe('Next')
  })

  it('renders the progress line when given', () => {
    const c = mount(CardFeedback, { props: { ...base, progress: 'Level 1 · 1 more correct to level 2' } })
    expect(c.get('[data-testid="progress-line"]').text()).toBe('Level 1 · 1 more correct to level 2')
  })

  it('omits it when null', () => {
    const c = mount(CardFeedback, { props: { ...base, progress: null } })
    expect(c.find('[data-testid="progress-line"]').exists()).toBe(false)
  })
})
