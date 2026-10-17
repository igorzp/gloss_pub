import { BUILD_VERSION } from '../../src/shared/version'
test('build version is a non-empty string', () => {
  expect(typeof BUILD_VERSION).toBe('string')
  expect(BUILD_VERSION.length).toBeGreaterThan(0)
})
