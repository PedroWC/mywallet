import { Pool as PgPool } from 'pg';
import { validarDatabaseUrl } from './conexao';
import { tiposDoDriver } from './tipos';

export type Pool = PgPool;

export type OpcoesDoPool = {
  max?: number;
  /** Teto de uma instrução, em ms; 0 desliga. */
  statementTimeoutMs?: number;
};

export function criarPool(url: string, opcoes: OpcoesDoPool = {}): Pool {
  const pool = new PgPool({
    connectionString: validarDatabaseUrl(url),
    max: opcoes.max ?? 10,
    // Sem teto, com o pool cheio as requisições esperariam para sempre.
    connectionTimeoutMillis: 60_000,
    statement_timeout: opcoes.statementTimeoutMs ?? 30_000,
    types: tiposDoDriver,
  });
  // Erro em conexão ociosa (ex.: o banco reiniciou) não pode derrubar o processo.
  pool.on('error', () => {});
  // `pool.on('error')` não cobre conexão emprestada: se o banco cair entre duas consultas, o erro
  // volta na próxima em vez de virar exceção não capturada.
  pool.on('connect', (cx) => cx.on('error', () => {}));
  return pool;
}
