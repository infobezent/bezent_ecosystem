import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Vitest 4 no longer excludes `dist` by default, and `npm run build` emits compiled tests there.
    exclude: [...configDefaults.exclude, '**/dist/**'],
    // Vitest 4's vi.restoreAllMocks() no longer clears call history, so clear it before each test.
    clearMocks: true,
    fileParallelism: false,
    pool: 'forks',
    execArgv: ['--max-old-space-size=4096'],
  },
});
