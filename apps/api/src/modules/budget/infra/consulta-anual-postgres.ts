import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar } from '../../../infra/postgres/linhas';
import { Competencia, deDecimal } from '../../../shared-kernel';
import type { ConsultaAnual, LinhaCategoriaMes, LinhaMensal } from '../domain';
import { totaisPorCompetencia } from './consulta-resumo-postgres';

/** Relatório anual: os mesmos totais por competência do resumo do mês (`totaisPorCompetencia`). */
export class ConsultaAnualPostgres implements ConsultaAnual {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async iniciarRetrato(): Promise<void> {
    await this.cx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
  }

  /** Mesma regra de `SQL_POR_CATEGORIA` do resumo, agrupada também por competência. */
  async categoriasDoAno(ano: number): Promise<LinhaCategoriaMes[]> {
    const r = await consultar<{ id: number | null; nome: string | null; mes: number; total: string }>(
      this.cx,
      `SELECT c.id, c.nome, EXTRACT(MONTH FROM l.competencia)::int AS mes,
              SUM(CASE l.tipo WHEN 'DESPESA' THEN l.valor ELSE -l.valor END) AS total
       FROM lancamento l LEFT JOIN categoria c ON c.id = l.categoria_id AND c.usuario_id = $1
       WHERE l.usuario_id = $1
         AND l.competencia BETWEEN to_date($2, 'YYYY-MM-DD') AND to_date($3, 'YYYY-MM-DD')
         AND l.tipo IN ('DESPESA', 'ESTORNO')
       GROUP BY c.id, c.nome, EXTRACT(MONTH FROM l.competencia)`,
      [this.usuarioId, Competencia.de(ano, 1).primeiroDia(), Competencia.de(ano, 12).primeiroDia()],
    );
    return r.map((l) => ({
      categoriaId: l.id,
      nome: l.nome,
      mes: Number(l.mes),
      total: deDecimal(l.total),
    }));
  }

  async agregarAno(ano: number, o: { incluirTerceiros: boolean }): Promise<LinhaMensal[]> {
    // `hoje` só afeta as colunas "até hoje" do resumo, que o anual não usa.
    const totais = await totaisPorCompetencia(
      this.cx,
      this.usuarioId,
      Competencia.de(ano, 1),
      Competencia.de(ano, 12),
      { hoje: `${ano}-12-31`, incluirTerceiros: o.incluirTerceiros },
    );
    return [...totais].map(([comp, t]) => ({
      competencia: Competencia.de(Number(comp.slice(0, 4)), Number(comp.slice(5, 7))),
      receitas: t.receitas,
      despesasFixas: t.despesasFixas,
      despesasVariaveis: t.despesasVariaveis,
      estornos: t.estornos,
      aportes: t.aportes,
      retiradasReserva: t.retiradasReserva,
    }));
  }
}
