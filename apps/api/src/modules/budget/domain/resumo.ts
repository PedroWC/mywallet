import { type Centavos, Competencia, type DataCivil } from '../../../shared-kernel';
import type {
  AgregadosDoMes,
  GastoDoDia,
  TotalPorCategoria,
  TotalPorMeio,
  TotalPorResponsavel,
} from './agregados';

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
  gastoDiario: GastoDoDia[];
  gastoPorDia: Centavos | null;
  projecao: Centavos | null;
  porMeio: TotalPorMeio[];
  porResponsavel: TotalPorResponsavel[];
  porCategoria: TotalPorCategoria[];
  aReceber: Centavos;
  fixosPendentes: number;
  pendentesClassificacao: number;
}

function periodoDe(c: Competencia, hoje: DataCivil): Periodo {
  const cmp = c.compare(Competencia.daData(hoje));
  return cmp < 0 ? 'PASSADO' : cmp > 0 ? 'FUTURO' : 'ATUAL';
}

/** RN-MES-03/04: despesas = fixos + (variáveis − estornos); saldo = receitas − despesas − aportes. Fonte única. */
export function despesasESaldo(a: {
  receitas: Centavos;
  despesasFixas: Centavos;
  despesasVariaveis: Centavos;
  estornos: Centavos;
  aportes: Centavos;
}): { fixos: Centavos; variaveis: Centavos; despesas: Centavos; saldo: Centavos } {
  const fixos = a.despesasFixas;
  const variaveis = a.despesasVariaveis - a.estornos;
  const despesas = fixos + variaveis;
  return { fixos, variaveis, despesas, saldo: a.receitas - despesas - a.aportes };
}

/**
 * `c.aReceber` vem do `settlement` (RN-ARE-02: soma dos saldos positivos, todas as competências).
 * RN-MES-03..05 / HU-16: despesas = fixos + (variáveis − estornos); saldo = receitas − despesas − aportes.
 * Gasto por dia: no mês atual, (variáveis − estornos) com data entre o 1º dia do mês civil de hoje e hoje,
 * ÷ dia de hoje — compras de antes do 1º dia que entram na competência pelo fechamento do cartão ficam fora
 * do gasto por dia, mas seguem nos totais; projeção = fixos + líquido × dias do mês ÷ dia de hoje,
 * arredondada só no fim. No passado, total real ÷ dias do mês (sem projeção, HU-16 #5); no futuro, nenhum.
 */
export function calcularResumo(
  a: AgregadosDoMes,
  c: { competencia: Competencia; hoje: DataCivil; aReceber: Centavos },
): ResumoMes {
  const { fixos, variaveis, despesas, saldo } = despesasESaldo(a);
  const periodo = periodoDe(c.competencia, c.hoje);
  const diasDoMes = c.competencia.diasNoMes();
  let gastoPorDia: Centavos | null = null;
  let projecao: Centavos | null = null;
  if (periodo === 'ATUAL') {
    const diaDeHoje = Number(c.hoje.slice(8, 10));
    const liquidoAteHoje = a.variaveisAteHoje - a.estornosAteHoje;
    gastoPorDia = Math.round(liquidoAteHoje / diaDeHoje);
    projecao = fixos + Math.round((liquidoAteHoje * diasDoMes) / diaDeHoje);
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
    saldo,
    gastoDiario: periodo === 'FUTURO' ? [] : a.gastoDiario,
    gastoPorDia,
    projecao,
    porMeio: a.porMeio,
    porResponsavel: a.porResponsavel,
    porCategoria: a.porCategoria,
    aReceber: c.aReceber,
    fixosPendentes: a.fixosPendentes,
    pendentesClassificacao: a.pendentesClassificacao,
  };
}
