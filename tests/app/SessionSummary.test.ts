import { mount } from '@vue/test-utils'
import SessionSummary from '../../src/app/components/SessionSummary.vue'
import type { SummaryResponse } from '../../src/shared/api'

const base: SummaryResponse = {
  date: '2026-10-17',
  counts: { correct: 3, hinted: 0, wrong: 1, almost: 0 },
  transitions: [],
  streak: 0,
}

describe('SessionSummary', () => {
  it('shows the hinted count when above zero', () => {
    const w = mount(SessionSummary, { props: { summary: { ...base, counts: { ...base.counts, hinted: 2 } } } })
    expect(w.find('.counts').text()).toBe('✅ 3 correct · ❌ 1 wrong · 💡 2 with hint')
  })

  it('omits the hinted part when zero', () => {
    const w = mount(SessionSummary, { props: { summary: base } })
    expect(w.find('.counts').text()).toBe('✅ 3 correct · ❌ 1 wrong')
    expect(w.text()).not.toContain('with hint')
  })
})
