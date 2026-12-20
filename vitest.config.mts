import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/e2e/**', 'tests/seguridad*.test.ts', 'node_modules/**'],
    isolate: true,
    maxWorkers: 4,
    testTimeout: 15000,
    hookTimeout: 30000,
  },
});
