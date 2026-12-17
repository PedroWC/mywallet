import type { Conexao } from '../../../infra/postgres/conexao';
import { executar } from '../../../infra/postgres/linhas';
import type { Centavos, Competencia } from '../../../shared-kernel';
import type { RepositorioMetas } from '../domain';

/** Valor em centavos inteiros; o banco divide em `numeric`, sem ponto flutuante. */
const SQL_UPSERT = `
  INSERT INTO meta_mensal (usuario_id, competencia, valor_meta, pct_receita)
  VALUES ($1, to_date($2, 'YYYY-MM-DD'), ($3::numeric / 100), $4)
  ON CONFLICT (usuario_id, competencia)
  DO UPDATE SET valor_meta = excluded.valor_meta, pct_receita = excluded.pct_receita`;

export class RepositorioMetasPostgres implements RepositorioMetas {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async definir(c: Competencia, m: { valor: Centavos | null; percentual: number | null }): Promise<void> {
    await executar(this.cx, SQL_UPSERT, [this.usuarioId, c.primeiroDia(), m.valor, m.percentual]);
  }
}
