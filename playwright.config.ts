import { defineConfig, devices } from '@playwright/test';

const usaServidorExterno = Boolean(process.env.E2E_BASE_URL);
const puertoE2e = process.env.E2E_PORT || '3099';
const baseURL = process.env.E2E_BASE_URL || `http://127.0.0.1:${puertoE2e}`;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  webServer: usaServidorExterno
    ? undefined
    : {
        command: 'node --import tsx src/server.ts',
        url: `${baseURL}/api/salud`,
        reuseExistingServer: !process.env.CI,
        timeout: 30000,
        env: {
          NODE_ENV: 'test',
          PORT: puertoE2e,
          BARISTA_PASSWORD: process.env.BARISTA_PASSWORD || 'cafe123',
          ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'origen2024',
        },
      },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
