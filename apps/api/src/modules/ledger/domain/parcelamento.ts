import { LIMITE_MESES_GERACAO } from '@extrato/shared';
import {
  adicionarDias,
  type Centavos,
  Competencia,
  type DataCivil,
  ErroDeNegocio,
  falha,
  normalizarEstabelecimento,
  ok,
  type Result,
  ultimoDiaDoMes,
  VALOR_MAXIMO_CENTAVOS,
} from '../../../shared-kernel';
import { CompetenciaCalculator } from './competencia-calculator';
import {
  dataMuitoFutura,
  estabelecimentoVazio,
  primeiraCompetenciaMuitoFutura,
  valorInvalido,
} from './erros';
import type { DadosLancamento, MeioParaCompetencia } from './lancamento';
import { LIMITE_DIAS_FUTURO } from './lancamento-factory';

export interface Parcelamento {
  id: number;
  descricao: string;
  estabelecimento: string;
  valorParcela: Centavos;
  totalParcelas: number;
  dataCompra: DataCivil;
  primeiraCompetencia: Competencia;
  meioPagamentoId: number;
  responsavelId: number;
  categoriaId: number | null;
  canceladoEm: Date | null;
}

export type DadosParcelamento = Omit<Parcelamento, 'id' | 'canceladoEm'>;

export type ParcelamentoVisao = Parcelamento & {
  meioNome: string;
  responsavelNome: string;
  categoriaNome: string | null;
  categoriaGrupo: string | null;
  parcelasRestantes: number;
  valorRestante: Centavos;
};

export interface EntradaParcelamento {
  estabelecimento: string;
  valorParcela: Centavos;
  totalParcelas: number;
  dataCompra: DataCivil;
  meioPagamentoId: number;
  responsavelId: number;
  categoriaId: number | null;
  /** `AAAA-MM` informada; `null` = calculada pela data da compra e pelo meio. */
  primeiraCompetencia: string | null;
}

/** Soma `n` meses; o dia é limitado ao último do mês de destino. */
export function adicionarMesesData(d: DataCivil, n: number): DataCivil {
  const alvo = Competencia.daData(d).adicionarMeses(n);
  const dia = Math.min(Number(d.slice(8, 10)), ultimoDiaDoMes(alvo.ano, alvo.mes));
  return `${alvo.toString()}-${String(dia).padStart(2, '0')}`;
}

const totalInvalido = () => {
  const mensagem = 'Use de 2 a 120 parcelas.';
  return new ErroDeNegocio('VALIDACAO', 'ENTRADA_INVALIDA', mensagem, {
    erros: [{ campo: 'totalParcelas', mensagem }],
  });
};

// biome-ignore lint/complexity/noStaticOnlyClass: contrato de docs/06 §6 (Factory)
export class ParcelamentoFactory {
  static criar(
    e: EntradaParcelamento,
    c: { hoje: DataCivil; meio: MeioParaCompetencia },
  ): Result<{ parcelamento: DadosParcelamento; parcelas: DadosLancamento[] }> {
    if (
      !Number.isSafeInteger(e.valorParcela) ||
      e.valorParcela < 1 ||
      e.valorParcela > VALOR_MAXIMO_CENTAVOS
    ) {
      return falha(valorInvalido());
    }
    if (!Number.isInteger(e.totalParcelas) || e.totalParcelas < 2 || e.totalParcelas > 120) {
      return falha(totalInvalido());
    }
    if (normalizarEstabelecimento(e.estabelecimento) === '') return falha(estabelecimentoVazio());
    // RN-LAN-10 vale só para a compra; parcelas futuras são isentas.
    if (e.dataCompra > adicionarDias(c.hoje, LIMITE_DIAS_FUTURO)) return falha(dataMuitoFutura());
    let primeira: Competencia;
    if (e.primeiraCompetencia !== null) {
      const p = Competencia.parse(e.primeiraCompetencia);
      if (!p.ok) return falha(p.erro);
      const limite = Competencia.daData(c.hoje).adicionarMeses(LIMITE_MESES_GERACAO);
      if (p.valor.compare(limite) > 0) return falha(primeiraCompetenciaMuitoFutura());
      primeira = p.valor;
    } else {
      primeira = CompetenciaCalculator.calcular(e.dataCompra, c.meio);
    }
    const estabelecimento = e.estabelecimento.trim();
    const parcelas: DadosLancamento[] = [];
    for (let n = 1; n <= e.totalParcelas; n++) {
      const data = adicionarMesesData(e.dataCompra, n - 1);
      const comp = CompetenciaCalculator.forcada(data, c.meio, primeira.adicionarMeses(n - 1));
      parcelas.push({
        tipo: 'DESPESA',
        data,
        competencia: comp.competencia,
        competenciaManual: comp.competenciaManual,
        estabelecimento,
        estabelecimentoNormalizado: normalizarEstabelecimento(estabelecimento),
        observacao: null,
        valor: e.valorParcela,
        meioPagamentoId: e.meioPagamentoId,
        responsavelId: e.responsavelId,
        categoriaId: e.categoriaId,
        pagoComReserva: false,
        aConfirmar: false,
        conferido: false,
        conferidoEm: null,
        parcelamentoId: null,
        recorrenciaId: null,
        parcelaNumero: n,
        importacaoId: null,
        chaveImportacao: null,
      });
    }
    return ok({
      parcelamento: {
        // Por ponto de código: não parte um emoji (par substituto) ao meio.
        descricao: Array.from(estabelecimento).slice(0, 120).join(''),
        estabelecimento,
        valorParcela: e.valorParcela,
        totalParcelas: e.totalParcelas,
        dataCompra: e.dataCompra,
        primeiraCompetencia: primeira,
        meioPagamentoId: e.meioPagamentoId,
        responsavelId: e.responsavelId,
        categoriaId: e.categoriaId,
      },
      parcelas,
    });
  }
}

/** RN-PAR-03/04: parcelas de competência posterior à atual e ainda não conferidas. */
export function parcelasAfetadas<T extends { competencia: Competencia; conferido: boolean }>(
  parcelas: T[],
  competenciaAtual: Competencia,
): T[] {
  return parcelas.filter((p) => p.competencia.compare(competenciaAtual) > 0 && !p.conferido);
}
