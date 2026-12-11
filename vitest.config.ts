import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'

const define = {
  __BUILD_VERSION__: JSON.stringify(process.env.WORKERS_CI_COMMIT_SHA ?? 'dev'),
}

const migrations = await readD1Migrations('migrations')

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
          css: { include: [/theme\.css/] }, // lets theme.test.ts read the raw stylesheet
          include: ['tests/shared/**/*.test.ts', 'tests/app/**/*.test.ts', 'tests/cli/**/*.test.ts'],
        },
      },
      {
        plugins: [
          cloudflareTest({
            wrangler: { configPath: './tests/worker/wrangler.test.jsonc' },
            miniflare: {
              bindings: {
                ACCESS_TEAM_DOMAIN: 'test.cloudflareaccess.com',
                ACCESS_AUD: 'test-aud',
                TEST_MIGRATIONS: migrations,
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
