import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { dividirSql } from './dividir-sql';
import type { Pool } from './pool';

const PADRAO = /^(\d{3})_.+\.sql$/;

export async function aplicarMigracoes(pool: Pool, diretorio: string): Promise<{ aplicadas: number[] }> {
  const arquivos = (await readdir(diretorio)).filter((a) => PADRAO.test(a)).sort();
  const cx = await pool.getConnection();
  const aplicadas: number[] = [];
  try {
    const existe = await cx.execute<{ N: number }>(
      "SELECT COUNT(*) AS n FROM user_tables WHERE table_name = 'SCHEMA_VERSION'",
    );
    const jaAplicadas = new Set<number>();
    if ((existe.rows?.[0]?.N ?? 0) > 0) {
      const r = await cx.execute<{ VERSAO: number }>('SELECT versao FROM schema_version');
      for (const linha of r.rows ?? []) jaAplicadas.add(Number(linha.VERSAO));
    }
    for (const arquivo of arquivos) {
      const versao = Number((PADRAO.exec(arquivo) as RegExpExecArray)[1]);
      if (jaAplicadas.has(versao)) continue;
      const comandos = dividirSql(await readFile(join(diretorio, arquivo), 'utf8'));
      try {
        for (const comando of comandos) await cx.execute(comando);
        await cx.commit();
      } catch (erro) {
        await cx.rollback().catch(() => {});
        throw new Error(`Falha na migração ${arquivo}: ${(erro as Error).message}`);
      }
      aplicadas.push(versao);
    }
  } finally {
    await cx.close();
  }
  return { aplicadas };
}
