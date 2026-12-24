import { defineConfig } from '@playwright/test';

/** Rodado por `bun run lighthouse` (scripts/lighthouse.ts). Fica fora do `test:e2e` (testDir próprio). */
export default defineConfig({
  testDir: 'lighthouse',
  workers: 1,
  retries: 0,
  timeout: 300_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
});
