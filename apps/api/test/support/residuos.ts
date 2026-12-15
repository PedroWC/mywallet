import type { Pool } from '../../src/infra/oracle/pool';
import { consultar } from './oracle';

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
    `SELECT c.table_name AS tabela, c.column_name AS coluna
       FROM user_tab_columns c JOIN user_tables t ON t.table_name = c.table_name
      WHERE c.column_name = 'USUARIO_ID'
     UNION
     SELECT cc.table_name, cc.column_name
       FROM user_constraints fk
       JOIN user_constraints pk ON pk.constraint_name = fk.r_constraint_name
       JOIN user_cons_columns cc ON cc.constraint_name = fk.constraint_name
      WHERE fk.constraint_type = 'R' AND pk.table_name = 'USUARIO'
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
