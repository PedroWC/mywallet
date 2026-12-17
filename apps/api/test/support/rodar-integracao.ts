/**
 * `bun run test:int`: sobe UM PostgreSQL de teste por execução e entrega a URL a todos os arquivos
 * por `POSTGRES_TEST_URL`. Assim o número de contêineres não depende de como o `bun test` carrega os
 * módulos (com `--isolate`/`--parallel` cada arquivo reavaliaria o singleton de `postgres.ts` e
 * subiria o seu). Com `POSTGRES_TEST_URL` já definida, usa esse banco e não sobe nada.
 *
 * Argumentos extras vão para o `bun test` (ex.: `bun run test:int -- apps/api/test/integracao/ledger`).
 */
import { join } from 'node:path';
import { iniciarContainerPostgres } from './postgres';

const RAIZ = join(import.meta.dir, '../../../..');
const extras = process.argv.slice(2);
const temCaminho = extras.some((a) => a.includes('/') || a.endsWith('.ts'));
const alvos = temCaminho ? [] : ['apps/api/test/integracao'];
const comando = ['bun', 'test', '--config=bunfig.int.toml', '--timeout', '120000', ...extras, ...alvos];

const banco = process.env.POSTGRES_TEST_URL ? undefined : await iniciarContainerPostgres();
const env = { ...process.env, ...(banco ? { POSTGRES_TEST_URL: banco.url } : {}) };
let codigo = 1;
try {
  const filho = Bun.spawn(comando, { cwd: RAIZ, env, stdio: ['inherit', 'inherit', 'inherit'] });
  for (const sinal of ['SIGINT', 'SIGTERM'] as const) process.on(sinal, () => filho.kill(sinal));
  codigo = await filho.exited;
} catch (e) {
  console.error('Não foi possível rodar o bun test:', e);
} finally {
  await banco?.parar().catch(() => {});
}
process.exit(codigo);
