import { LIMITE_MESES_GERACAO } from '@extrato/shared';
import {
  type Centavos,
  type Competencia,
  type DataCivil,
  falha,
  normalizarEstabelecimento,
  ok,
  type Result,
} from '../../../shared-kernel';
import { CompetenciaCalculator } from './competencia-calculator';
import { competenciaMuitoFutura } from './erros';
import type { DadosLancamento, MeioParaCompetencia } from './lancamento';
import { MEIO_SEM_FECHAMENTO } from './lancamento-factory';
import { cobre, type Recorrencia } from './recorrencia';

/** RN-REC-02: dia limitado ao último do mês. */
export function diaNaCompetencia(c: Competencia, dia: number): DataCivil {
  const d = Math.min(dia, c.diasNoMes());
  return `${c.toString()}-${String(d).padStart(2, '0')}`;
}

export type LancamentoPlanejado = { recorrenciaId: number; dados: DadosLancamento };

export function planejarGeracao(
  recorrencias: Recorrencia[],
  c: {
    competencia: Competencia;
    geradas: ReadonlySet<number>;
    valoresAnteriores: ReadonlyMap<number, Centavos>;
    meios: ReadonlyMap<number, MeioParaCompetencia>;
  },
): { planejados: LancamentoPlanejado[]; jaExistentes: number } {
  const planejados: LancamentoPlanejado[] = [];
  let jaExistentes = 0;
  for (const r of recorrencias) {
    if (!cobre(r, c.competencia)) continue;
    if (c.geradas.has(r.id)) {
      jaExistentes++;
      continue;
    }
    const meio = r.meioPagamentoId === null ? MEIO_SEM_FECHAMENTO : c.meios.get(r.meioPagamentoId);
    if (!meio) continue;
    const data = diaNaCompetencia(c.competencia, r.diaMes);
    const comp = CompetenciaCalculator.forcada(data, meio, c.competencia);
    planejados.push({
      recorrenciaId: r.id,
      dados: {
        tipo: r.tipo,
        data,
        competencia: comp.competencia,
        competenciaManual: comp.competenciaManual,
        estabelecimento: r.estabelecimento,
        estabelecimentoNormalizado: normalizarEstabelecimento(r.estabelecimento),
        observacao: null,
        valor: r.valorVariavel ? (c.valoresAnteriores.get(r.id) ?? r.valorPadrao) : r.valorPadrao,
        meioPagamentoId: r.meioPagamentoId,
        responsavelId: r.responsavelId,
        categoriaId: r.categoriaId,
        pagoComReserva: false,
        aConfirmar: r.valorVariavel,
        conferido: false,
        conferidoEm: null,
        parcelamentoId: null,
        recorrenciaId: r.id,
        parcelaNumero: null,
        importacaoId: null,
        chaveImportacao: null,
      },
    });
  }
  return { planejados, jaExistentes };
}

export function validarCompetenciaDeGeracao(alvo: Competencia, atual: Competencia): Result<void> {
  if (alvo.compare(atual.adicionarMeses(LIMITE_MESES_GERACAO)) > 0) return falha(competenciaMuitoFutura());
  return ok(undefined);
}
