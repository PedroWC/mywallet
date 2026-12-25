/**
 * `bun run lighthouse`: Lighthouse móvel da tela do mês, com sessão e dados (RNF-14). O Lighthouse CI só abre `/`,
 * sem API, e por isso só enxerga a tela de login.
 *
 * Usa a mesma infraestrutura do `test:e2e` (PostgreSQL descartável, admin de e2e e API), mas serve o build de
 * `apps/web/dist`: rode `bun run --filter @extrato/web build` antes.
 */
import { main } from './e2e';

if (import.meta.main) {
  process.exit(
    await main({
      config: 'apps/web/playwright.lighthouse.config.ts',
      web: 'preview',
      rotulo: 'lighthouse',
    }),
  );
}
