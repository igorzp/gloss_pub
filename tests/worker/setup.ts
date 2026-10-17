import { env } from 'cloudflare:workers'
import type { D1Migration } from '@cloudflare/vitest-plugin'

// The pool takes `define` only from wrangler config, so provide the build-time constant at runtime.
;(globalThis as { __BUILD_VERSION__?: string }).__BUILD_VERSION__ = 'test'

// Imported dynamically: `cloudflare:test` loads the worker entry, which reads __BUILD_VERSION__,
// so the global above must be set first (static imports are hoisted).
const { applyD1Migrations } = await import('cloudflare:test')
const testEnv = env as unknown as { DB: D1Database; TEST_MIGRATIONS: D1Migration[] }
await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS)

// Reset data before every test so tests are independent of order.
beforeEach(async () => {
  await testEnv.DB.batch([
    testEnv.DB.prepare('DELETE FROM words'), // cascades to meanings, answers, daily_plans
    testEnv.DB.prepare('DELETE FROM daily_completions'),
    testEnv.DB.prepare('DELETE FROM settings'),
    testEnv.DB.prepare('INSERT INTO settings (id, daily_learning, queue_size) VALUES (1, 10, 15)'),
  ])
})
