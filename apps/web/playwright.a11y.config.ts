import { defineConfig, devices } from '@playwright/test';

/** Rodado por `bun run a11y` (scripts/a11y.ts). Fica fora do `test:e2e` (testDir próprio). */
export default defineConfig({
  testDir: 'a11y',
  testMatch: '*.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 600_000,
  reporter: 'line',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.E2E_BASE_URL,
    locale: 'pt-BR',
    timezoneId: 'America/Campo_Grande',
  },
  projects: [{ name: 'chromium' }],
});
