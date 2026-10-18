import theme from '../../src/app/theme.css?raw'
import indexHtml from '../../index.html?raw'
import manifest from '../../public/manifest.webmanifest?raw'

it('defines the Paper light tokens', () => {
  for (const [k, v] of [['--paper', '#faf6ef'], ['--card', '#ffffff'], ['--line', '#ebe3d6'], ['--ink', '#2b2622'],
    ['--ink-soft', '#5d544b'], ['--muted', '#7a6f62'], ['--accent', '#c4572f'], ['--track', '#efe7da']])
    expect(theme).toMatch(new RegExp(`${k}:\\s*${v}`, 'i'))
})
it('overrides tokens for system dark mode', () => {
  expect(theme).toMatch(/@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{[^}]*--paper:/)
  expect(theme).toContain('color-scheme: light dark')
})
it('defines AA-safe accent text and button tokens in both themes', () => {
  const dark = /@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(theme)![1]
  const light = theme.slice(0, theme.indexOf('@media'))
  for (const block of [light, dark])
    for (const k of ['--accent-text', '--accent-strong']) expect(block).toMatch(new RegExp(`${k}:\\s*#[0-9a-f]{6}`, 'i'))
})
it('wraps long words inside cards', () => {
  expect(/\.card\s*\{([^}]*)\}/.exec(theme)![1]).toContain('overflow-wrap: anywhere')
})
it('sets light and dark theme-color and paper manifest colours', () => {
  expect(indexHtml).toMatch(/name="theme-color" content="#faf6ef" media="\(prefers-color-scheme: light\)"/)
  expect(indexHtml).toMatch(/name="theme-color" content="#[0-9a-f]{6}" media="\(prefers-color-scheme: dark\)"/i)
  expect(JSON.parse(manifest)).toMatchObject({ background_color: '#faf6ef', theme_color: '#faf6ef' })
})
