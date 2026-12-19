import type { Centavos, DataCivil } from '../../../shared-kernel';
import type { Combustivel } from './abastecimento';

/** Um abastecimento do veículo, com o valor do lançamento (centavos) e a data do abastecimento (RN-VEI-06). */
export interface PontoDeAbastecimento {
  lancamentoId: number;
  data: DataCivil;
  odometroKm: number;
  litrosMl: number;
  valor: Centavos;
  combustivel: Combustivel;
  tanqueCheio: boolean;
}

export type Agrupamento = 'mes' | 'trimestre' | 'ano';

export interface Consumo {
  km: number;
  litrosMl: number;
  /** km/l × 100, arredondado (12,22 km/l = 1222): inteiro, sem ponto flutuante. */
  kmPorLitroCentesimos: number;
  /** Nº de segmentos que entraram: é o tamanho da amostra. */
  segmentos: number;
}

export interface Totais {
  abastecimentos: number;
  /** Centavos. */
  gasto: Centavos;
  litrosMl: number;
  kmRodados: number;
  /** `null` = dados insuficientes (RN-VEI-07), nunca zero. */
  consumo: Consumo | null;
  /** R$/L em milésimos de real, ponderado por litros. */
  precoMedioLitroMilesimos: number | null;
  /** R$/km em milésimos de real, só com os abastecimentos que têm anterior. */
  custoPorKmMilesimos: number | null;
}

export interface Segmento {
  /** Lançamento do tanque cheio que fecha o segmento. */
  lancamentoId: number;
  dataFim: DataCivil;
  km: number;
  litrosMl: number;
  combustivel: Combustivel;
  /** `null` quando os dois tanques cheios são de combustíveis diferentes (Q-3). */
  kmPorLitroCentesimos: number | null;
}

export interface ItemDoPeriodo extends PontoDeAbastecimento {
  /** km desde o abastecimento anterior; `null` no primeiro do histórico. */
  kmDesdeAnterior: number | null;
  /** Só no que fecha um segmento. */
  kmPorLitroCentesimos: number | null;
}

export interface Estatisticas {
  totais: Totais;
  serie: (Totais & { periodo: string })[];
  segmentos: Segmento[];
  abastecimentos: ItemDoPeriodo[];
}

/** Divisão inteira arredondada (meio para cima); só inteiros (ADR-03). */
const dividir = (a: number, b: number): number => Math.floor((2 * a + b) / (2 * b));

function chaveDoPeriodo(data: DataCivil, agrupar: Agrupamento): string {
  const ano = data.slice(0, 4);
  const mes = Number(data.slice(5, 7));
  if (agrupar === 'ano') return ano;
  if (agrupar === 'trimestre') return `${ano}-T${Math.ceil(mes / 3)}`;
  return data.slice(0, 7);
}

function totalizar(itens: ItemDoPeriodo[], segmentos: Segmento[]): Totais {
  const gasto = itens.reduce((s, i) => s + i.valor, 0);
  const litrosMl = itens.reduce((s, i) => s + i.litrosMl, 0);
  const comAnterior = itens.filter((i) => i.kmDesdeAnterior !== null);
  const kmRodados = comAnterior.reduce((s, i) => s + (i.kmDesdeAnterior ?? 0), 0);
  const comConsumo = segmentos.filter((s) => s.kmPorLitroCentesimos !== null);
  const km = comConsumo.reduce((s, x) => s + x.km, 0);
  const litrosDoConsumo = comConsumo.reduce((s, x) => s + x.litrosMl, 0);
  return {
    abastecimentos: itens.length,
    gasto,
    litrosMl,
    kmRodados,
    consumo:
      comConsumo.length === 0
        ? null
        : {
            km,
            litrosMl: litrosDoConsumo,
            kmPorLitroCentesimos: dividir(km * 100_000, litrosDoConsumo),
            segmentos: comConsumo.length,
          },
    precoMedioLitroMilesimos: litrosMl === 0 ? null : dividir(gasto * 10_000, litrosMl),
    custoPorKmMilesimos:
      kmRodados === 0 ? null : dividir(comAnterior.reduce((s, i) => s + i.valor, 0) * 10, kmRodados),
  };
}

/**
 * RN-VEI-05..07. Entre dois tanques cheios consecutivos do mesmo veículo forma-se um segmento: km = diferença
 * dos odômetros e litros = soma dos abastecimentos depois do inicial, até o final inclusive (parciais entram).
 * O segmento pertence ao período da data de quem o fecha. Os pontos devem ser todos os do veículo, para o
 * "anterior" de um abastecimento existir mesmo fora do período; `de` e `ate` só recortam o resultado.
 */
export function calcularEstatisticas(
  pontos: readonly PontoDeAbastecimento[],
  periodo: { de: DataCivil; ate: DataCivil; agrupar: Agrupamento },
): Estatisticas {
  const ordenados = [...pontos].sort(
    (a, b) => a.data.localeCompare(b.data) || a.odometroKm - b.odometroKm || a.lancamentoId - b.lancamentoId,
  );

  const segmentos: Segmento[] = [];
  let ultimoCheio: number | null = null;
  ordenados.forEach((p, i) => {
    if (!p.tanqueCheio) return;
    if (ultimoCheio !== null) {
      const inicio = ordenados[ultimoCheio] as PontoDeAbastecimento;
      const litrosMl = ordenados.slice(ultimoCheio + 1, i + 1).reduce((s, x) => s + x.litrosMl, 0);
      const km = p.odometroKm - inicio.odometroKm;
      segmentos.push({
        lancamentoId: p.lancamentoId,
        dataFim: p.data,
        km,
        litrosMl,
        combustivel: p.combustivel,
        kmPorLitroCentesimos: inicio.combustivel === p.combustivel ? dividir(km * 100_000, litrosMl) : null,
      });
    }
    ultimoCheio = i;
  });
  const consumoDoFim = new Map(segmentos.map((s) => [s.lancamentoId, s.kmPorLitroCentesimos]));

  const itens: ItemDoPeriodo[] = ordenados.map((p, i) => ({
    ...p,
    kmDesdeAnterior: i === 0 ? null : p.odometroKm - (ordenados[i - 1] as PontoDeAbastecimento).odometroKm,
    kmPorLitroCentesimos: consumoDoFim.get(p.lancamentoId) ?? null,
  }));

  const dentro = (d: DataCivil) => d >= periodo.de && d <= periodo.ate;
  const itensDoPeriodo = itens.filter((i) => dentro(i.data));
  const segmentosDoPeriodo = segmentos.filter((s) => dentro(s.dataFim));

  const chaves = [...new Set(itensDoPeriodo.map((i) => chaveDoPeriodo(i.data, periodo.agrupar)))].sort();
  const serie = chaves.map((periodoChave) => ({
    periodo: periodoChave,
    ...totalizar(
      itensDoPeriodo.filter((i) => chaveDoPeriodo(i.data, periodo.agrupar) === periodoChave),
      segmentosDoPeriodo.filter((s) => chaveDoPeriodo(s.dataFim, periodo.agrupar) === periodoChave),
    ),
  }));

  return {
    totais: totalizar(itensDoPeriodo, segmentosDoPeriodo),
    serie,
    segmentos: segmentosDoPeriodo,
    abastecimentos: itensDoPeriodo,
  };
}
