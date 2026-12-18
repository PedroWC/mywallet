import { Pool as PgPool } from 'pg';
import { validarDatabaseUrl } from './conexao';
import { medirConsultas } from './medidor-de-consulta';
import { tiposDoDriver } from './tipos';

export type Pool = PgPool;

export type LogPool = { warn(o: object, m: string): void };

export type OpcoesDoPool = {
  /** Sem logger (CLIs e testes) os erros de conexão seguem silenciosos. */
  logger?: LogPool;
  max?: number;
  /** Teto de uma instrução, em ms; 0 desliga. */
  statementTimeoutMs?: number;
  /** Consulta acima disto vira `warn` (O-03); 0 ou ausente desliga. */
  consultaLentaMs?: number;
  /** Só para testes do medidor. */
  relogioDoMedidor?: () => number;
};

/**
 * Do erro de conexão só vão ao log o SQLSTATE/código e o nome: a mensagem pode trazer host, usuário ou
 * valores da linha (RNF-09).
 */
function resumoDoErro(e: unknown): { code?: string; nome: string } {
  const code = typeof e === 'object' && e !== null ? (e as { code?: unknown }).code : undefined;
  return {
    ...(typeof code === 'string' ? { code } : {}),
    nome: e instanceof Error ? e.name : 'desconhecido',
  };
}

export function criarPool(url: string, opcoes: OpcoesDoPool = {}): Pool {
  const pool = new PgPool({
    connectionString: validarDatabaseUrl(url),
    max: opcoes.max ?? 10,
    // Sem teto, com o pool cheio as requisições esperariam para sempre.
    connectionTimeoutMillis: 60_000,
    statement_timeout: opcoes.statementTimeoutMs ?? 30_000,
    types: tiposDoDriver,
  });
  const registrar = (erro: unknown): void => {
    opcoes.logger?.warn(resumoDoErro(erro), 'erro na conexao do pool');
  };
  // Erro em conexão ociosa (ex.: o banco reiniciou) não pode derrubar o processo.
  pool.on('error', registrar);
  // `pool.on('error')` não cobre conexão emprestada: se o banco cair entre duas consultas, o erro
  // volta na próxima em vez de virar exceção não capturada.
  pool.on('connect', (cx) => cx.on('error', registrar));
  medirConsultas(pool, {
    limiteMs: opcoes.consultaLentaMs ?? 0,
    logger: opcoes.logger,
    ...(opcoes.relogioDoMedidor ? { agora: opcoes.relogioDoMedidor } : {}),
  });
  return pool;
}
