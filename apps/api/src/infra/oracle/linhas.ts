import type { BindParameters } from 'oracledb';
import type { Conexao } from './conexao';

/** Linhas de um SELECT (formato objeto, colunas em maiúsculas). */
export async function linhas<T>(cx: Conexao, sql: string, binds: BindParameters): Promise<T[]> {
  const r = await cx.execute<T>(sql, binds);
  return r.rows ?? [];
}

/** Instante de auditoria (UTC) em ISO 8601; `null` passa adiante. */
export const isoOuNulo = (d: Date | null): string | null => (d === null ? null : d.toISOString());
