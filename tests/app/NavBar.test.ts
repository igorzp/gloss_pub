import navSource from '../../src/app/components/NavBar.vue?raw'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import NavBar from '../../src/app/components/NavBar.vue'

describe('NavBar', () => {
  it('renders the five links with a labelled Settings link last', async () => {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { template: '<div/>' } }] })
    await router.push('/')
    const w = mount(NavBar, { global: { plugins: [router] } })
    const links = w.findAll('a')
    expect(links.map((l) => l.attributes('href'))).toEqual(['/', '/words', '/practice', '/stats', '/settings'])
    expect(links.slice(0, 4).map((l) => l.text())).toEqual(['Today', 'Words', 'Practice', 'Stats'])
    expect(links[4].attributes('aria-label')).toBe('Settings')
  })

  it('keeps every link a 44px tap target', () => {
    const src = navSource
    const rule = /\.nav a \{([^}]*)\}/.exec(src)![1]
    expect(rule).toContain('min-height: 44px')
    expect(rule).toContain('min-width: 44px')
    expect(rule).toContain('justify-content: center')
  })
})
