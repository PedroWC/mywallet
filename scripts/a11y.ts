/**
 * `bun run a11y`: axe em todas as rotas do app, nos temas claro e escuro, em 360 e 1440 px, com a conta vazia e
 * povoada. Lista as violações de qualquer gravidade e grava o detalhe em `apps/web/test-results/a11y.json`.
 * Violação não derruba o comando: é ferramenta de auditoria. O `test:e2e` é que barra as graves.
 *
 * Usa a mesma infraestrutura do `test:e2e` e serve o build de `apps/web/dist`: rode
 * `bun run --filter @extrato/web build` antes.
 */
import { main } from './e2e';

if (import.meta.main) {
  process.exit(await main({ config: 'apps/web/playwright.a11y.config.ts', web: 'preview', rotulo: 'a11y' }));
}
