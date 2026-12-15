import { defineConfig, devices } from '@playwright/test';

/**
 * Rodado por `bun run telas` (scripts/capturar-telas.ts): povoa dados fictícios e salva as capturas
 * em `docs/imagens/`. Fica fora do `test:e2e` (testDir próprio).
 */
export default defineConfig({
  testDir: 'telas',
  workers: 1,
  retries: 0,
  timeout: 300_000,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.E2E_BASE_URL,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    // Aparece na lista de sessões: um celular, não o Chrome de desktop.
    userAgent: devices['iPhone 13'].userAgent,
    trace: 'retain-on-failure',
    locale: 'pt-BR',
    timezoneId: 'America/Campo_Grande',
  },
  projects: [{ name: 'chromium' }],
});
