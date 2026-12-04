import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/seguridad*.test.ts'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
    isolate: true,
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 20000,
  },
});
