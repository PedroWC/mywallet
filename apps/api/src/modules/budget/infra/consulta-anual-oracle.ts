import type { Conexao } from '../../../infra/oracle/conexao';
import { Competencia } from '../../../shared-kernel';
import type { ConsultaAnual, LinhaMensal } from '../domain';
import { totaisPorCompetencia } from './consulta-resumo-oracle';

/** Relatório anual: os mesmos totais por competência do resumo do mês (`totaisPorCompetencia`). */
export class ConsultaAnualOracle implements ConsultaAnual {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async iniciarRetrato(): Promise<void> {
    await this.cx.execute('SET TRANSACTION READ ONLY');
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
