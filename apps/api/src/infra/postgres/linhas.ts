import type { Conexao } from './conexao';

/** Valor aceito como parâmetro posicional (`$1`, `$2`...). */
export type Parametro =
  | string
  | number
  | boolean
  | Date
  | null
  | readonly (string | number | boolean | null)[];

/** Linhas de um SELECT (ou de um `RETURNING`), com as colunas em minúsculas como no banco. */
export async function consultar<T extends object>(
  cx: Conexao,
  sql: string,
  params: readonly Parametro[] = [],
): Promise<T[]> {
  const r = await cx.query<T>(sql, params as Parametro[]);
  return r.rows;
}

/** Executa um comando e devolve quantas linhas ele afetou. */
export async function executar(cx: Conexao, sql: string, params: readonly Parametro[] = []): Promise<number> {
  const r = await cx.query(sql, params as Parametro[]);
  return r.rowCount ?? 0;
}

/** Instante de auditoria (UTC) em ISO 8601; `null` passa adiante. */
export const isoOuNulo = (d: Date | null): string | null => (d === null ? null : d.toISOString());

/**
 * Roda `fn` sob um SAVEPOINT. No PostgreSQL um erro aborta a transação inteira; com o ponto de
 * salvamento, quem captura o erro (nome duplicado, filho existente) pode seguir na mesma transação.
 * Exige transação aberta (Unit of Work).
 */
export async function comPontoDeSalvamento<T>(cx: Conexao, fn: () => Promise<T>): Promise<T> {
  await cx.query('SAVEPOINT ponto');
  try {
    const resultado = await fn();
    await cx.query('RELEASE SAVEPOINT ponto');
    return resultado;
  } catch (erro) {
    await cx.query('ROLLBACK TO SAVEPOINT ponto');
    await cx.query('RELEASE SAVEPOINT ponto');
    throw erro;
  }
}
