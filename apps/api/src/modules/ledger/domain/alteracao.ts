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
import { resolverCompetencia, validarCamposPorTipo, validarEntrada } from './lancamento-factory';

export interface ResultadoAlteracao {
  dados: DadosLancamento;
  mudouChaveDuplicidade: boolean;
  /** RN-LAN-08/09: a alteração muda um campo vinculado (tipo, valor, data, meio ou competência). */
  mudouCampoVinculado: boolean;
}

type CamposDoVinculo = Pick<DadosLancamento, 'tipo' | 'valor' | 'data' | 'meioPagamentoId' | 'competencia'>;

/**
 * RN-LAN-08/09: campos que o vínculo com o item da fatura usa — tipo (DESPESA × ESTORNO casa pelo
 * sinal do item, RN-FAT-13), valor, data, meio e competência. Mudar qualquer um desfaz a conferência
 * (e o vínculo) e é bloqueado pela fatura fechada.
 */
export function mudaCampoVinculado(atual: CamposDoVinculo, novos: CamposDoVinculo): boolean {
  return (
    novos.tipo !== atual.tipo ||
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
  const t = validarCamposPorTipo(e, e.meioPagamentoId === null ? null : c.meio);
  if (!t.ok) return falha(t.erro);
  const comp = competenciaDaAlteracao(atual, e, c.meio);
  if (!comp.ok) return falha(comp.erro);

  const valorMudou = e.valor !== atual.valor;
  const mudou = mudaCampoVinculado(atual, { ...e, competencia: comp.valor.competencia });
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
    mudouCampoVinculado: mudou,
  });
}
