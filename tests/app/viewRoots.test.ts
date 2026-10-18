import { expect, it } from 'vitest'

const views = import.meta.glob('../../src/app/views/*.vue', { query: '?raw', import: 'default', eager: true })

it('every view renders a single <main class="page"> root', () => {
  expect(Object.keys(views).length).toBeGreaterThan(0)
  for (const [path, source] of Object.entries(views)) {
    const template = /<template>\s*([\s\S]*)<\/template>\s*(<style|$)/.exec(source as string)![1]
    expect(template.trimStart().startsWith('<main class="page">'), path).toBe(true)
    expect(template.trimEnd().endsWith('</main>'), path).toBe(true)
  }
})
