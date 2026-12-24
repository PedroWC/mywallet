import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import { type Centavos, Competencia, deDecimal } from '../../../shared-kernel';
import type { RepositorioTetos, TetoVigente } from '../domain';

/** Valor em centavos inteiros; o banco divide em `numeric`, sem ponto flutuante (ADR-03). */
const SQL_UPSERT = `
  INSERT INTO meta_categoria (usuario_id, categoria_id, competencia, valor_teto)
  VALUES ($1, $2, to_date($3, 'YYYY-MM-DD'), ($4::numeric / 100))
  ON CONFLICT (usuario_id, categoria_id, competencia) DO UPDATE SET valor_teto = excluded.valor_teto`;

const SQL_VIGENTES = `
  SELECT DISTINCT ON (m.categoria_id)
         m.categoria_id, m.valor_teto, to_char(m.competencia, 'YYYY-MM') AS desde
  FROM meta_categoria m
  WHERE m.usuario_id = $1 AND m.competencia <= to_date($2, 'YYYY-MM-DD')
  ORDER BY m.categoria_id, m.competencia DESC`;

export class RepositorioTetosPostgres implements RepositorioTetos {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async definir(categoriaId: number, c: Competencia, valor: Centavos | null): Promise<void> {
    await executar(this.cx, SQL_UPSERT, [this.usuarioId, categoriaId, c.primeiroDia(), valor]);
  }

  async vigentesEm(c: Competencia): Promise<TetoVigente[]> {
    const linhas = await consultar<{ categoria_id: number; valor_teto: string | null; desde: string }>(
      this.cx,
      SQL_VIGENTES,
      [this.usuarioId, c.primeiroDia()],
    );
    return linhas.map((l) => {
      const desde = Competencia.parse(l.desde);
      if (!desde.ok) throw desde.erro;
      return {
        categoriaId: l.categoria_id,
        valor: l.valor_teto === null ? null : deDecimal(l.valor_teto),
        desde: desde.valor,
      };
    });
  }
}
