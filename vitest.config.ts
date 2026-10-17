import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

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
      // 'worker' project is added in Task 2
    ],
  },
})
