import { type DataCivil, falha, normalizarEstabelecimento, ok, type Result } from '../../../shared-kernel';
import { confirmacaoConferidoNecessaria } from './erros';
import type { DadosLancamento, EntradaLancamento, Lancamento, MeioParaCompetencia } from './lancamento';
import { resolverCompetencia, validarEntrada } from './lancamento-factory';

export interface ResultadoAlteracao {
  dados: DadosLancamento;
  mudouValorDataOuMeio: boolean;
  mudouChaveDuplicidade: boolean;
}

export function aplicarAlteracao(
  atual: Lancamento,
  e: EntradaLancamento,
  c: { hoje: DataCivil; meio: MeioParaCompetencia; confirmarConferido: boolean },
): Result<ResultadoAlteracao> {
  const dataMudou = e.data !== atual.data;
  const v = validarEntrada(e, c.hoje, dataMudou);
  if (!v.ok) return falha(v.erro);
  const comp = resolverCompetencia(e, c.meio);
  if (!comp.ok) return falha(comp.erro);

  const valorMudou = e.valor !== atual.valor;
  const mudouValorDataOuMeio = valorMudou || dataMudou || e.meioPagamentoId !== atual.meioPagamentoId;
  if (atual.conferido && mudouValorDataOuMeio && !c.confirmarConferido) {
    return falha(confirmacaoConferidoNecessaria());
  }
  const desfazConferencia = atual.conferido && mudouValorDataOuMeio;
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
      aConfirmar: valorMudou ? false : atual.aConfirmar,
      conferido: desfazConferencia ? false : atual.conferido,
      conferidoEm: desfazConferencia ? null : atual.conferidoEm,
      parcelamentoId: atual.parcelamentoId,
    },
    mudouValorDataOuMeio,
    mudouChaveDuplicidade: valorMudou || dataMudou || normalizado !== atual.estabelecimentoNormalizado,
  });
}
