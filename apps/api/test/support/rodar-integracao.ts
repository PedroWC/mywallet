/**
 * `bun run test:int`: sobe UM Oracle de teste por execução e entrega a URL a todos os arquivos
 * por `ORACLE_TEST_URL`. Assim o número de contêineres não depende de como o `bun test` carrega os
 * módulos (com `--isolate`/`--parallel` cada arquivo reavaliaria o singleton de `oracle.ts` e
 * subiria o seu). Com `ORACLE_TEST_URL` já definida, usa esse banco e não sobe nada.
 *
 * Argumentos extras vão para o `bun test` (ex.: `bun run test:int -- apps/api/test/integracao/ledger`).
 */
import { join } from 'node:path';
import { IMAGEM_ORACLE, iniciarContainerOracle } from './oracle';

const RAIZ = join(import.meta.dir, '../../../..');
const extras = process.argv.slice(2);
const temCaminho = extras.some((a) => a.includes('/') || a.endsWith('.ts'));
const alvos = temCaminho ? [] : ['apps/api/test/integracao'];
const comando = ['bun', 'test', '--config=bunfig.int.toml', '--timeout', '300000', ...extras, ...alvos];

function oraclesLigados(): string {
  const r = Bun.spawnSync([
    'docker',
    'ps',
    '--filter',
    `ancestor=${IMAGEM_ORACLE}`,
    '--format',
    '{{.Names}}',
  ]);
  return r.stdout.toString().trim().split('\n').filter(Boolean).join(', ') || 'nenhum';
}

async function subirOracle(): Promise<{ url: string; parar(): Promise<void> }> {
  try {
    return await iniciarContainerOracle();
  } catch (e) {
    console.error(
      [
        'O Oracle de teste não ficou pronto.',
        `Oracles ligados agora: ${oraclesLigados()}.`,
        'Cada Oracle Free usa cerca de 2 GiB; se o Docker não tem memória para mais um, o contêiner',
        'morre por falta de memória (OOM) antes de "DATABASE IS READY" ("Log stream ended").',
        'Libere memória no Docker ou aponte ORACLE_TEST_URL para um Oracle já ligado.',
      ].join('\n'),
    );
    throw e;
  }
}

const oracle = process.env.ORACLE_TEST_URL ? undefined : await subirOracle();
const env = { ...process.env, ...(oracle ? { ORACLE_TEST_URL: oracle.url } : {}) };
let codigo = 1;
try {
  const filho = Bun.spawn(comando, { cwd: RAIZ, env, stdio: ['inherit', 'inherit', 'inherit'] });
  for (const sinal of ['SIGINT', 'SIGTERM'] as const) process.on(sinal, () => filho.kill(sinal));
  codigo = await filho.exited;
} catch (e) {
  console.error('Não foi possível rodar o bun test:', e);
} finally {
  await oracle?.parar().catch(() => {});
}
process.exit(codigo);
