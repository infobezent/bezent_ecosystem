import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/applications/hrms/__tests__/recruitmentAbuseLoad.abuse.ts'],
    fileParallelism: false,
    testTimeout: 120_000,
  },
});
