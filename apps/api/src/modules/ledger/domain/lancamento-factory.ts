import {
  adicionarDias,
  type Centavos,
  Competencia,
  type DataCivil,
  falha,
  normalizarEstabelecimento,
  ok,
  type Result,
  VALOR_MAXIMO_CENTAVOS,
} from '../../../shared-kernel';
import { CompetenciaCalculator } from './competencia-calculator';
import {
  campoNaoAplicavel,
  dataMuitoFutura,
  entradaInvalida,
  estabelecimentoVazio,
  reservaSoDespesa,
  valorInvalido,
} from './erros';
import type { DadosLancamento, EntradaLancamento, MeioParaCompetencia } from './lancamento';

export const LIMITE_DIAS_FUTURO = 366;

/** Valor em centavos: inteiro seguro entre 1 e o máximo (RN-LAN-01). */
export function validarValor(valor: Centavos): Result<void> {
  if (!Number.isSafeInteger(valor) || valor < 1 || valor > VALOR_MAXIMO_CENTAVOS)
    return falha(valorInvalido());
  return ok(undefined);
}

/** RN-LAN-10: no máximo `LIMITE_DIAS_FUTURO` dias à frente de hoje. */
export function validarDataNaoMuitoFutura(data: DataCivil, hoje: DataCivil): Result<void> {
  if (data > adicionarDias(hoje, LIMITE_DIAS_FUTURO)) return falha(dataMuitoFutura());
  return ok(undefined);
}

/** Validações compartilhadas por criação e alteração. `validarData` = RN-LAN-10. */
export function validarEntrada(e: EntradaLancamento, hoje: DataCivil, validarData: boolean): Result<void> {
  const valor = validarValor(e.valor);
  if (!valor.ok) return valor;
  if (normalizarEstabelecimento(e.estabelecimento) === '') return falha(estabelecimentoVazio());
  if (validarData) {
    const data = validarDataNaoMuitoFutura(e.data, hoje);
    if (!data.ok) return data;
  }
  if (e.pagoComReserva && e.tipo !== 'DESPESA') return falha(reservaSoDespesa());
  return ok(undefined);
}

/** Meio "virtual" do aporte à reserva: sem fechamento, a competência é o mês da data (RN-RES-07). */
export const MEIO_SEM_FECHAMENTO: MeioParaCompetencia = {
  tipo: 'CONTA',
  diaFechamento: null,
  convencao: 'FIM_CICLO',
};

/**
 * RN-LAN-12: cada tipo aceita só os campos que fazem sentido. `meio` é o meio resolvido (nulo no aporte).
 * Aporte: sem meio nem categoria. Receita: sem categoria e sem cartão de crédito (a competência de
 * fatura não se aplica a entrada de dinheiro). Demais tipos exigem meio.
 */
export function validarCamposPorTipo(
  e: Pick<EntradaLancamento, 'tipo' | 'meioPagamentoId' | 'categoriaId'>,
  meio: MeioParaCompetencia | null,
): Result<void> {
  if (e.tipo === 'APORTE_RESERVA') {
    if (e.meioPagamentoId !== null) {
      return falha(campoNaoAplicavel('meioPagamentoId', 'O aporte à reserva não tem meio de pagamento.'));
    }
  } else if (e.meioPagamentoId === null) {
    return falha(entradaInvalida('meioPagamentoId', 'Escolha o meio de pagamento.'));
  }
  if ((e.tipo === 'APORTE_RESERVA' || e.tipo === 'RECEITA') && e.categoriaId !== null) {
    const quem = e.tipo === 'RECEITA' ? 'A receita' : 'O aporte à reserva';
    return falha(campoNaoAplicavel('categoriaId', `${quem} não tem categoria.`));
  }
  if (e.tipo === 'RECEITA' && meio?.tipo === 'CREDITO') {
    return falha(campoNaoAplicavel('meioPagamentoId', 'A receita não pode entrar em cartão de crédito.'));
  }
  return ok(undefined);
}

/** Resolve a competência: informada = manual (RN-LAN-04); senão calculada (RN-LAN-03). */
export function resolverCompetencia(
  e: EntradaLancamento,
  meio: MeioParaCompetencia,
): Result<{ competencia: Competencia; competenciaManual: boolean }> {
  if (e.competencia !== null) {
    const c = Competencia.parse(e.competencia);
    if (!c.ok) return falha(c.erro);
    return ok({ competencia: c.valor, competenciaManual: true });
  }
  return ok({ competencia: CompetenciaCalculator.calcular(e.data, meio), competenciaManual: false });
}

// biome-ignore lint/complexity/noStaticOnlyClass: contrato de docs/06 §6 (Factory)
export class LancamentoFactory {
  static criar(
    e: EntradaLancamento,
    c: { hoje: DataCivil; meio: MeioParaCompetencia },
  ): Result<DadosLancamento> {
    const v = validarEntrada(e, c.hoje, true);
    if (!v.ok) return falha(v.erro);
    const t = validarCamposPorTipo(e, e.meioPagamentoId === null ? null : c.meio);
    if (!t.ok) return falha(t.erro);
    const comp = resolverCompetencia(e, c.meio);
    if (!comp.ok) return falha(comp.erro);
    return ok({
      tipo: e.tipo,
      data: e.data,
      competencia: comp.valor.competencia,
      competenciaManual: comp.valor.competenciaManual,
      estabelecimento: e.estabelecimento.trim(),
      estabelecimentoNormalizado: normalizarEstabelecimento(e.estabelecimento),
      observacao: e.observacao,
      valor: e.valor,
      meioPagamentoId: e.meioPagamentoId,
      responsavelId: e.responsavelId,
      categoriaId: e.categoriaId,
      pagoComReserva: e.pagoComReserva,
      aConfirmar: false,
      conferido: false,
      conferidoEm: null,
      parcelamentoId: null,
      recorrenciaId: null,
      parcelaNumero: null,
      importacaoId: null,
      chaveImportacao: null,
    });
  }
}
