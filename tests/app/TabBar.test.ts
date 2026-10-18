import tabSource from '../../src/app/components/TabBar.vue?raw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import App from '../../src/app/App.vue'
import TabBar from '../../src/app/components/TabBar.vue'
import StudyHeader from '../../src/app/components/StudyHeader.vue'
import { chrome, useStudying } from '../../src/app/chrome'

vi.mock('../../src/app/store/words', () => ({
  loadWords: vi.fn(),
  startVisibilityRefresh: vi.fn(() => () => {}),
}))
enableAutoUnmount(afterEach)

async function makeRouter(path = '/') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:p(.*)*', component: { template: '<div/>' } }],
  })
  await router.push(path)
  await router.isReady()
  return router
}

describe('TabBar', () => {
  it('renders the five tabs in order with labels', async () => {
    const w = mount(TabBar, { global: { plugins: [await makeRouter()] } })
    const links = w.findAll('a')
    expect(links.map((l) => l.attributes('href'))).toEqual(['/', '/words', '/practice', '/stats', '/settings'])
    expect(links.map((l) => l.text())).toEqual(['Today', 'Words', 'Practice', 'Stats', 'Settings'])
    for (const l of links) expect(l.find('svg').attributes('aria-hidden')).toBe('true')
  })

  it('marks the current tab active', async () => {
    const w = mount(TabBar, { global: { plugins: [await makeRouter('/words')] } })
    const active = w.findAll('a.active')
    expect(active.map((l) => l.text())).toEqual(['Words'])
  })

  it('keeps 44px tap targets', () => {
    const rule = /\.tabbar a \{([^}]*)\}/.exec(tabSource)![1]
    expect(rule).toContain('min-height: 44px')
    expect(rule).toContain('min-width: 44px')
  })
})

describe('StudyHeader', () => {
  it('shows "5 of 12" and emits close', async () => {
    const w = mount(StudyHeader, { props: { index: 4, total: 12, label: 'Session' } })
    expect(w.text()).toContain('5 of 12')
    expect(w.text()).toContain('Session')
    const bar = w.find('[role="progressbar"]')
    expect(bar.attributes('aria-valuenow')).toBe('4')
    expect(bar.attributes('aria-valuemax')).toBe('12')
    await w.get('button[aria-label="Close"]').trigger('click')
    expect(w.emitted('close')).toHaveLength(1)
  })
})

describe('chrome', () => {
  it('chrome.studying resets on unmount', () => {
    const w = mount(
      defineComponent({
        setup() {
          useStudying(() => true)
          return () => null
        },
      }),
    )
    expect(chrome.studying).toBe(true)
    w.unmount()
    expect(chrome.studying).toBe(false)
  })
})

describe('App', () => {
  it('hides the tab bar while studying', async () => {
    const router = await makeRouter()
    const w = mount(App, { global: { plugins: [router] } })
    expect(w.find('nav').exists()).toBe(true)
    chrome.studying = true
    await w.vm.$nextTick()
    expect(w.find('nav').exists()).toBe(false)
    chrome.studying = false
  })

  it('marks its root as studying so pages drop the tab-bar room', async () => {
    const router = await makeRouter()
    const w = mount(App, { global: { plugins: [router] } })
    expect(w.classes()).not.toContain('studying')
    chrome.studying = true
    await w.vm.$nextTick()
    expect(w.classes()).toContain('studying')
    chrome.studying = false
  })
})
