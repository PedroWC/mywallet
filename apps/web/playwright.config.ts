import { defineConfig, devices } from '@playwright/test';

/** Rodado por `bun run test:e2e` (scripts/e2e.ts), que sobe PostgreSQL, API e Vite e define E2E_*. */
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL,
    viewport: { width: 390, height: 844 },
    trace: 'retain-on-failure',
    locale: 'pt-BR',
    timezoneId: 'America/Campo_Grande',
  },
  // Chromium aceita cookie `Secure` em http://localhost (o refresh token usa Secure).
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 } } },
  ],
});
