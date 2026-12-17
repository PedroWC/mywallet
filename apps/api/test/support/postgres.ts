import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { types } from 'pg';
import { GenericContainer, Wait } from 'testcontainers';
import type { Conexao } from '../../src/infra/postgres/conexao';
import { aplicarMigracoes } from '../../src/infra/postgres/migrador';
import { criarPool, type Pool } from '../../src/infra/postgres/pool';
import { tiposDoDriver } from '../../src/infra/postgres/tipos';

export type BancoDeTeste = { url: string; pool: Pool };

const DIRETORIO_MIGRACOES = join(import.meta.dir, '../../../../db/migrations');

let instancia: Promise<BancoDeTeste> | undefined;

export const IMAGEM_POSTGRES = 'postgres:18.7-alpine';
/** Mesma collation da produção (docker-compose.yml): ordenação por nome em pt-BR. */
export const INITDB_ARGS = '--locale-provider=icu --icu-locale=pt-BR --locale=C.UTF-8';

/**
 * Sobe um PostgreSQL descartável (o Ryuk do Testcontainers o remove quando o processo sai).
 * `bun run test:int` chama isto UMA vez e passa a URL aos arquivos por `POSTGRES_TEST_URL`.
 */
export async function iniciarContainerPostgres(): Promise<{ url: string; parar(): Promise<void> }> {
  // Senha gerada por execução (só alfanuméricos); a URL a carrega para o resto da suíte.
  const senha = randomBytes(12).toString('hex');
  const container = await new GenericContainer(IMAGEM_POSTGRES)
    .withEnvironment({
      POSTGRES_USER: 'extrato',
      POSTGRES_PASSWORD: senha,
      POSTGRES_DB: 'extrato',
      POSTGRES_INITDB_ARGS: INITDB_ARGS,
    })
    .withCommand(['postgres', '-c', 'fsync=off', '-c', 'max_connections=200'])
    .withExposedPorts(5432)
    // A primeira mensagem vem do servidor temporário do initdb; a segunda, do definitivo.
    .withWaitStrategy(Wait.forLogMessage(/database system is ready to accept connections/, 2))
    .withStartupTimeout(120_000)
    .start();
  return {
    url: `postgres://extrato:${senha}@${container.getHost()}:${container.getMappedPort(5432)}/extrato`,
    parar: async () => {
      await container.stop();
    },
  };
}

/** Contêiner subido por este processo (undefined quando veio de POSTGRES_TEST_URL). */
let containerProprio: { parar(): Promise<void> } | undefined;

async function iniciar(): Promise<BancoDeTeste> {
  // Sem POSTGRES_TEST_URL (ex.: `bun test` direto num arquivo) o processo sobe o próprio contêiner.
  let url = process.env.POSTGRES_TEST_URL;
  if (!url) {
    const container = await iniciarContainerPostgres();
    containerProprio = container;
    url = container.url;
  }
  const pool = criarPool(url, { max: 4 });
  await aplicarMigracoes(pool, DIRETORIO_MIGRACOES);
  return { url, pool };
}

export function obterBancoDeTeste(): Promise<BancoDeTeste> {
  instancia ??= iniciar();
  return instancia;
}

/**
 * Fecha o pool e para o contêiner que este processo subiu (não toca num banco de POSTGRES_TEST_URL).
 * Tolerante a falhas: usado em `finally` (ex.: `scripts/e2e.ts`).
 */
export async function pararBancoDeTeste(): Promise<void> {
  const atual = instancia;
  instancia = undefined;
  if (atual) {
    const banco = await atual.catch(() => undefined);
    await banco?.pool.end().catch(() => {});
  }
  const container = containerProprio;
  containerProprio = undefined;
  await container?.parar().catch(() => {});
}

/** Pool (cada comando é confirmado sozinho) ou conexão com transação aberta pelo teste. */
export type Alvo = Pool | Conexao;

/** Só nas asserções: `numeric` vira número e `boolean` vira 0/1. A aplicação não usa estes parsers. */
const TIPOS_DE_ASSERCAO = {
  getTypeParser(oid: number, formato?: 'text' | 'binary') {
    if (oid === types.builtins.NUMERIC) return Number;
    if (oid === types.builtins.BOOL) return (v: string) => (v === 't' ? 1 : 0);
    return tiposDoDriver.getTypeParser(oid, formato);
  },
};

/** `:nome` → `$n`. Só troca nomes presentes em `binds` (não toca em `::tipo` nem em `HH24:MI`). */
function posicional(texto: string, binds: Record<string, unknown>): { text: string; values: unknown[] } {
  const values: unknown[] = [];
  const posicoes = new Map<string, number>();
  const text = texto.replace(/(?<!:):([A-Za-z_]\w*)/g, (trecho, nome: string) => {
    if (!(nome in binds)) return trecho;
    let n = posicoes.get(nome);
    if (n === undefined) {
      n = values.push(binds[nome]);
      posicoes.set(nome, n);
    }
    return `$${n}`;
  });
  return { text, values };
}

async function rodar(alvo: Alvo, texto: string, binds: Record<string, unknown>) {
  return alvo.query<Record<string, unknown>>({ ...posicional(texto, binds), types: TIPOS_DE_ASSERCAO });
}

/** Consulta para asserções: binds nomeados e colunas em MAIÚSCULAS. */
export async function consultar<T extends object>(
  alvo: Alvo,
  texto: string,
  binds: Record<string, unknown> = {},
): Promise<T[]> {
  const r = await rodar(alvo, texto, binds);
  return r.rows.map(
    (linha) => Object.fromEntries(Object.entries(linha).map(([k, v]) => [k.toUpperCase(), v])) as T,
  );
}

/** Comando avulso; devolve o número de linhas afetadas. */
export async function executar(
  alvo: Alvo,
  texto: string,
  binds: Record<string, unknown> = {},
): Promise<number> {
  return (await rodar(alvo, texto, binds)).rowCount ?? 0;
}

/** INSERT avulso que devolve o `id` gerado. */
export async function inserir(
  alvo: Alvo,
  texto: string,
  binds: Record<string, unknown> = {},
): Promise<number> {
  const [linha] = await consultar<{ ID: number }>(alvo, `${texto} RETURNING id`, binds);
  return (linha as { ID: number }).ID;
}

/** Roda `fn` numa conexão com transação aberta; confirma no fim, desfaz se `fn` lançar. */
export async function emTransacao<T>(pool: Pool, fn: (cx: Conexao) => Promise<T>): Promise<T> {
  const cx = await pool.connect();
  try {
    await cx.query('BEGIN');
    const valor = await fn(cx);
    await cx.query('COMMIT');
    return valor;
  } catch (erro) {
    await cx.query('ROLLBACK').catch(() => {});
    throw erro;
  } finally {
    cx.release();
  }
}
