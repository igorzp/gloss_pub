import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { cloudflareTest } from '@cloudflare/vitest-pool-workers'

const define = {
  __BUILD_VERSION__: JSON.stringify(process.env.WORKERS_CI_COMMIT_SHA ?? 'dev'),
}

export default defineConfig({
  test: {
    globals: true,
    projects: [
      {
        plugins: [vue()],
        define,
        test: {
          name: 'unit',
          globals: true,
          environment: 'jsdom',
          include: ['tests/shared/**/*.test.ts', 'tests/app/**/*.test.ts'],
        },
      },
      {
        plugins: [
          cloudflareTest({
            wrangler: { configPath: './wrangler.jsonc' },
            miniflare: {
              // wrangler.jsonc's date can be newer than the bundled workerd supports
              compatibilityDate: '2026-08-22',
              bindings: {
                ACCESS_TEAM_DOMAIN: 'test.cloudflareaccess.com',
                ACCESS_AUD: 'test-aud',
              },
            },
          }),
        ],
        test: {
          name: 'worker',
          globals: true,
          setupFiles: ['tests/worker/setup.ts'],
          include: ['tests/worker/**/*.test.ts'],
        },
      },
    ],
  },
})
