import {
  type Competencia,
  type DataCivil,
  falha,
  normalizarEstabelecimento,
  ok,
  type Result,
} from '../../../shared-kernel';
import { confirmacaoConferidoNecessaria } from './erros';
import type { DadosLancamento, EntradaAlteracao, Lancamento, MeioParaCompetencia } from './lancamento';
import { resolverCompetencia, validarEntrada } from './lancamento-factory';

export interface ResultadoAlteracao {
  dados: DadosLancamento;
  mudouChaveDuplicidade: boolean;
  /** RN-LAN-08/09: a alteração desfaz o vínculo com a fatura e é bloqueada pela fatura fechada. */
  mudouValorDataMeioOuCompetencia: boolean;
}

type CamposDoVinculo = Pick<DadosLancamento, 'valor' | 'data' | 'meioPagamentoId' | 'competencia'>;

/** RN-LAN-08/09: mudanças que desfazem a conferência (e o vínculo) e que a fatura fechada bloqueia. */
export function mudaValorDataMeioOuCompetencia(atual: CamposDoVinculo, novos: CamposDoVinculo): boolean {
  return (
    novos.valor !== atual.valor ||
    novos.data !== atual.data ||
    novos.meioPagamentoId !== atual.meioPagamentoId ||
    !novos.competencia.equals(atual.competencia)
  );
}

/** RN-LAN-04/05: competência omitida preserva a manual e, sem mudar data nem meio, a gravada. */
function competenciaDaAlteracao(
  atual: Lancamento,
  e: EntradaAlteracao,
  meio: MeioParaCompetencia,
): Result<{ competencia: Competencia; competenciaManual: boolean }> {
  if (e.competencia === undefined) {
    const dataOuMeioMudou = e.data !== atual.data || e.meioPagamentoId !== atual.meioPagamentoId;
    if (atual.competenciaManual || !dataOuMeioMudou) {
      return ok({ competencia: atual.competencia, competenciaManual: atual.competenciaManual });
    }
  }
  return resolverCompetencia({ ...e, competencia: e.competencia ?? null }, meio);
}

export function aplicarAlteracao(
  atual: Lancamento,
  e: EntradaAlteracao,
  c: { hoje: DataCivil; meio: MeioParaCompetencia; confirmarConferido: boolean },
): Result<ResultadoAlteracao> {
  const dataMudou = e.data !== atual.data;
  const v = validarEntrada({ ...e, competencia: e.competencia ?? null }, c.hoje, dataMudou);
  if (!v.ok) return falha(v.erro);
  const comp = competenciaDaAlteracao(atual, e, c.meio);
  if (!comp.ok) return falha(comp.erro);

  const valorMudou = e.valor !== atual.valor;
  const mudou = mudaValorDataMeioOuCompetencia(atual, { ...e, competencia: comp.valor.competencia });
  if (atual.conferido && mudou && !c.confirmarConferido) {
    return falha(confirmacaoConferidoNecessaria());
  }
  const desfazConferencia = atual.conferido && mudou;
  const normalizado = normalizarEstabelecimento(e.estabelecimento);

  return ok({
    dados: {
      tipo: e.tipo,
      data: e.data,
      competencia: comp.valor.competencia,
      competenciaManual: comp.valor.competenciaManual,
      estabelecimento: e.estabelecimento.trim(),
      estabelecimentoNormalizado: normalizado,
      observacao: e.observacao,
      valor: e.valor,
      meioPagamentoId: e.meioPagamentoId,
      responsavelId: e.responsavelId,
      categoriaId: e.categoriaId,
      pagoComReserva: e.pagoComReserva,
      // RN-REC-03/HU-13 #4: salvar a edição confirma o valor, mesmo sem mudá-lo.
      aConfirmar: false,
      conferido: desfazConferencia ? false : atual.conferido,
      conferidoEm: desfazConferencia ? null : atual.conferidoEm,
      parcelamentoId: atual.parcelamentoId,
      recorrenciaId: atual.recorrenciaId,
      parcelaNumero: atual.parcelaNumero,
      importacaoId: atual.importacaoId,
      chaveImportacao: atual.chaveImportacao,
    },
    mudouChaveDuplicidade: valorMudou || dataMudou || normalizado !== atual.estabelecimentoNormalizado,
    mudouValorDataMeioOuCompetencia: mudou,
  });
}
