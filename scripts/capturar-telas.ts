/**
 * `bun run telas`: gera as capturas de tela do README em `docs/imagens/`.
 *
 * Usa a mesma infraestrutura do `test:e2e` (PostgreSQL descartável, admin de e2e, API e Vite), mas roda
 * os specs de `apps/web/telas/`, que povoam dados fictícios e salvam os PNGs.
 */
import { main } from './e2e';

if (import.meta.main) {
  process.exit(await main({ config: 'apps/web/playwright.telas.config.ts', rotulo: 'telas' }));
}
