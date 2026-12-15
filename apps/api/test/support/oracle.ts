import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { GenericContainer, Wait } from 'testcontainers';
import { aplicarMigracoes } from '../../src/infra/oracle/migrador';
import { criarPool } from '../../src/infra/oracle/pool';

type Pool = Awaited<ReturnType<typeof criarPool>>;
export type OracleDeTeste = { url: string; pool: Pool };

const DIRETORIO_MIGRACOES = join(import.meta.dir, '../../../../db/migrations');

let instancia: Promise<OracleDeTeste> | undefined;

export const IMAGEM_ORACLE = 'gvenzl/oracle-free:23-slim-faststart';

/**
 * Sobe um Oracle Free descartável (o Ryuk do Testcontainers o remove quando o processo sai).
 * `bun run test:int` chama isto UMA vez e passa a URL aos arquivos por `ORACLE_TEST_URL`.
 */
export async function iniciarContainerOracle(): Promise<{ url: string; parar(): Promise<void> }> {
  // Senhas geradas por execução (só alfanuméricos); a URL as carrega para o resto da suíte.
  const senhaAdmin = randomBytes(12).toString('hex');
  const senhaApp = randomBytes(12).toString('hex');
  const container = await new GenericContainer(IMAGEM_ORACLE)
    .withEnvironment({
      ORACLE_PASSWORD: senhaAdmin,
      APP_USER: 'extrato',
      APP_USER_PASSWORD: senhaApp,
    })
    .withExposedPorts(1521)
    .withWaitStrategy(Wait.forLogMessage('DATABASE IS READY TO USE!'))
    .withStartupTimeout(240_000)
    .start();
  return {
    url: `oracle://extrato:${senhaApp}@${container.getHost()}:${container.getMappedPort(1521)}/FREEPDB1`,
    parar: async () => {
      await container.stop();
    },
  };
}

/** Contêiner subido por este processo (undefined quando veio de ORACLE_TEST_URL). */
let containerProprio: { parar(): Promise<void> } | undefined;

async function iniciar(): Promise<OracleDeTeste> {
  // Sem ORACLE_TEST_URL (ex.: `bun test` direto num arquivo) o processo sobe o próprio contêiner.
  let url = process.env.ORACLE_TEST_URL;
  if (!url) {
    const container = await iniciarContainerOracle();
    containerProprio = container;
    url = container.url;
  }
  const pool = await criarPool(url, { min: 1, max: 4 });
  await aplicarMigracoes(pool, DIRETORIO_MIGRACOES);
  await aguardarProntidao(pool);
  return { url, pool };
}

/**
 * Logo após o DDL (ex.: 007 altera `meta_mensal`), uma leitura em `SET TRANSACTION READ ONLY` pode falhar
 * com ORA-01466; sonda as tabelas lidas assim, com retentativa (teto de ~10 s), antes de liberar a suíte.
 */
async function aguardarProntidao(pool: Pool): Promise<void> {
  const limite = Date.now() + 10_000;
  for (;;) {
    const cx = await pool.getConnection();
    try {
      await cx.execute('SET TRANSACTION READ ONLY');
      for (const t of ['meta_mensal', 'lancamento', 'acerto']) {
        await cx.execute(`SELECT 1 FROM ${t} WHERE ROWNUM = 1`);
      }
      return;
    } catch (e) {
      if (Date.now() > limite) throw e;
      await new Promise((r) => setTimeout(r, 250));
    } finally {
      await cx.rollback().catch(() => {});
      await cx.close();
    }
  }
}

export function obterOracleDeTeste(): Promise<OracleDeTeste> {
  instancia ??= iniciar();
  return instancia;
}

/**
 * Fecha o pool e para o contêiner que este processo subiu (não toca num Oracle de ORACLE_TEST_URL).
 * Tolerante a falhas: usado em `finally` (ex.: `scripts/e2e.ts`).
 */
export async function pararOracleDeTeste(): Promise<void> {
  const atual = instancia;
  instancia = undefined;
  if (atual) {
    const oracle = await atual.catch(() => undefined);
    await oracle?.pool.close(0).catch(() => {});
  }
  const container = containerProprio;
  containerProprio = undefined;
  await container?.parar().catch(() => {});
}

/** Consulta avulsa para asserções (autocommit; colunas em MAIÚSCULAS). */
export async function consultar<T extends object>(
  pool: Pool,
  texto: string,
  binds: Record<string, unknown> = {},
): Promise<T[]> {
  const cx = await pool.getConnection();
  try {
    const r = await cx.execute<T>(texto, binds as never, { autoCommit: true });
    return r.rows ?? [];
  } finally {
    await cx.close();
  }
}
