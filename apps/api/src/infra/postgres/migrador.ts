import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool } from './pool';

const PADRAO = /^(\d{3})_.+\.sql$/;
/** Chave do advisory lock: impede que duas instâncias da API migrem ao mesmo tempo. */
const TRAVA_MIGRACAO = 7_219_001;

/** Aplica as migrações pendentes, cada arquivo numa transação (DDL do PostgreSQL é transacional). */
export async function aplicarMigracoes(pool: Pool, diretorio: string): Promise<{ aplicadas: number[] }> {
  const arquivos = (await readdir(diretorio)).filter((a) => PADRAO.test(a)).sort();
  const cx = await pool.connect();
  const aplicadas: number[] = [];
  try {
    await cx.query('SELECT pg_advisory_lock($1)', [TRAVA_MIGRACAO]);
    const existe = await cx.query<{ existe: boolean }>(
      "SELECT to_regclass('schema_version') IS NOT NULL AS existe",
    );
    const jaAplicadas = new Set<number>();
    if (existe.rows[0]?.existe) {
      const r = await cx.query<{ versao: number }>('SELECT versao FROM schema_version');
      for (const linha of r.rows) jaAplicadas.add(linha.versao);
    }
    for (const arquivo of arquivos) {
      const versao = Number((PADRAO.exec(arquivo) as RegExpExecArray)[1]);
      if (jaAplicadas.has(versao)) continue;
      const script = await readFile(join(diretorio, arquivo), 'utf8');
      try {
        await cx.query('BEGIN');
        await cx.query(script);
        await cx.query('COMMIT');
      } catch (erro) {
        await cx.query('ROLLBACK').catch(() => {});
        throw new Error(`Falha na migração ${arquivo}: ${(erro as Error).message}`);
      }
      aplicadas.push(versao);
    }
  } finally {
    await cx.query('SELECT pg_advisory_unlock($1)', [TRAVA_MIGRACAO]).catch(() => {});
    cx.release();
  }
  return { aplicadas };
}
