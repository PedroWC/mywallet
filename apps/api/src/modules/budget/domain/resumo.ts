import { type Centavos, Competencia, type DataCivil } from '../../../shared-kernel';
import type { AgregadosDoMes, TotalPorCategoria, TotalPorMeio, TotalPorResponsavel } from './agregados';

export type Periodo = 'PASSADO' | 'ATUAL' | 'FUTURO';

/** Resumo do mês sem a avaliação do orçamento (campos de `ResumoMesDto` exceto `orcamento`). */
export interface ResumoMes {
  competencia: string;
  periodo: Periodo;
  receitas: Centavos;
  despesas: Centavos;
  fixos: Centavos;
  variaveis: Centavos;
  aportes: Centavos;
  saldo: Centavos;
  gastoPorDia: Centavos | null;
  projecao: Centavos | null;
  porMeio: TotalPorMeio[];
  porResponsavel: TotalPorResponsavel[];
  porCategoria: TotalPorCategoria[];
  aReceberTerceiros: Centavos;
  fixosPendentes: number;
  pendentesClassificacao: number;
}

function periodoDe(c: Competencia, hoje: DataCivil): Periodo {
  const cmp = c.compare(Competencia.daData(hoje));
  return cmp < 0 ? 'PASSADO' : cmp > 0 ? 'FUTURO' : 'ATUAL';
}

/**
 * RN-MES-03..05 / HU-16: despesas = fixos + (variáveis − estornos); saldo = receitas − despesas − aportes.
 * Gasto por dia: no mês atual, variáveis até hoje ÷ dia de hoje (com projeção); no passado, total real ÷ dias
 * do mês (sem projeção, HU-16 #5); no futuro, nenhum dos dois.
 */
export function calcularResumo(
  a: AgregadosDoMes,
  c: { competencia: Competencia; hoje: DataCivil },
): ResumoMes {
  const fixos = a.despesasFixas;
  const variaveis = a.despesasVariaveis - a.estornos;
  const despesas = fixos + variaveis;
  const periodo = periodoDe(c.competencia, c.hoje);
  const diasDoMes = c.competencia.diasNoMes();
  let gastoPorDia: Centavos | null = null;
  let projecao: Centavos | null = null;
  if (periodo === 'ATUAL') {
    const diaDeHoje = Number(c.hoje.slice(8, 10));
    gastoPorDia = Math.round((a.variaveisAteHoje - a.estornosAteHoje) / diaDeHoje);
    projecao = fixos + gastoPorDia * diasDoMes;
  } else if (periodo === 'PASSADO') {
    gastoPorDia = Math.round(variaveis / diasDoMes);
  }
  return {
    competencia: c.competencia.toString(),
    periodo,
    receitas: a.receitas,
    despesas,
    fixos,
    variaveis,
    aportes: a.aportes,
    saldo: a.receitas - despesas - a.aportes,
    gastoPorDia,
    projecao,
    porMeio: a.porMeio,
    porResponsavel: a.porResponsavel,
    porCategoria: a.porCategoria,
    aReceberTerceiros: a.aReceberTerceiros,
    fixosPendentes: a.fixosPendentes,
    pendentesClassificacao: a.pendentesClassificacao,
  };
}
