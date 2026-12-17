import type { Pool } from '../../src/infra/postgres/pool';
import { consultar } from './postgres';

const NOME_SEGURO = /^[A-Z_]+$/;

/**
 * Colunas que apontam para um usuário, lidas do dicionário: toda coluna `USUARIO_ID` de tabela e
 * toda coluna de FK para `usuario` (ex.: `CONVITE.CRIADO_POR`). Tabela nova entra sozinha.
 * Por decisão, colunas sem FK e com outro nome ficam de fora: é o caso de `auditoria`
 * (`ator_id`/`alvo_id`), que guarda só ids depois da exclusão (o e-mail e o ip são expurgados).
 */
export async function colunasDeUsuario(pool: Pool): Promise<{ tabela: string; coluna: string }[]> {
  const linhas = await consultar<{ TABELA: string; COLUNA: string }>(
    pool,
    `SELECT upper(c.table_name) AS tabela, upper(c.column_name) AS coluna
       FROM information_schema.columns c
       JOIN information_schema.tables t
         ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
      WHERE c.table_schema = current_schema() AND c.column_name = 'usuario_id'
     UNION
     SELECT upper(cl.relname), upper(a.attname)
       FROM pg_constraint fk
       JOIN pg_class cl ON cl.oid = fk.conrelid
       JOIN pg_attribute a ON a.attrelid = fk.conrelid AND a.attnum = ANY(fk.conkey)
      WHERE fk.contype = 'f' AND fk.confrelid = 'usuario'::regclass
     ORDER BY 1, 2`,
  );
  return linhas.map((l) => {
    if (!NOME_SEGURO.test(l.TABELA) || !NOME_SEGURO.test(l.COLUNA)) {
      throw new Error(`Nome inesperado no dicionário: ${l.TABELA}.${l.COLUNA}`);
    }
    return { tabela: l.TABELA, coluna: l.COLUNA };
  });
}

/** `TABELA.COLUNA` → quantas linhas apontam para o usuário (RF-CFG-03: resíduo zero). */
export async function linhasDoUsuario(pool: Pool, usuarioId: number): Promise<Record<string, number>> {
  const contagem: Record<string, number> = {};
  for (const { tabela, coluna } of await colunasDeUsuario(pool)) {
    // Nomes vêm do dicionário e foram validados por NOME_SEGURO; o valor vai por bind.
    const [linha] = await consultar<{ N: number }>(
      pool,
      `SELECT COUNT(*) AS n FROM ${tabela} WHERE ${coluna} = :id`,
      { id: usuarioId },
    );
    contagem[`${tabela}.${coluna}`] = linha?.N ?? 0;
  }
  return contagem;
}
