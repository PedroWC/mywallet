import type { Conexao } from '../../../infra/oracle/conexao';
import type { Centavos, Competencia } from '../../../shared-kernel';
import type { RepositorioMetas } from '../domain';

/** `:valor` vai em centavos inteiros (bind numérico exato) e o Oracle divide em NUMBER decimal. */
const SQL_MERGE = `
  MERGE INTO meta_mensal m
  USING (SELECT :usuarioId AS usuario_id, TO_DATE(:comp, 'YYYY-MM-DD') AS competencia FROM dual) s
  ON (m.usuario_id = s.usuario_id AND m.competencia = s.competencia)
  WHEN MATCHED THEN UPDATE SET m.valor_meta = (:valor / 100), m.pct_receita = :pct
  WHEN NOT MATCHED THEN INSERT (usuario_id, competencia, valor_meta, pct_receita)
    VALUES (s.usuario_id, s.competencia, (:valor / 100), :pct)`;

export class RepositorioMetasOracle implements RepositorioMetas {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async definir(c: Competencia, m: { valor: Centavos | null; percentual: number | null }): Promise<void> {
    await this.cx.execute(SQL_MERGE, {
      usuarioId: this.usuarioId,
      comp: c.primeiroDia(),
      valor: m.valor,
      pct: m.percentual,
    });
  }
}
