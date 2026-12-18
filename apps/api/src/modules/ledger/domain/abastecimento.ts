import { type Centavos, type DataCivil, falha, ok, type Result } from '../../../shared-kernel';
import { odometroIncoerente } from './erros';

export type Combustivel = 'GASOLINA' | 'ETANOL' | 'DIESEL' | 'GNV' | 'OUTRO';

/**
 * Dados de abastecimento de um lançamento (RN-VEI-02). Tudo em inteiros, sem ponto flutuante (ADR-03):
 * preço em milésimos de real (5,899 → 5899) e litros em mililitros (33,904 L → 33904).
 */
export interface DadosAbastecimento {
  veiculoId: number;
  odometroKm: number;
  precoLitroMilesimos: number;
  litrosMl: number;
  combustivel: Combustivel;
  tanqueCheio: boolean;
}

export type AbastecimentoVisao = DadosAbastecimento & { lancamentoId: number; veiculoNome: string };

export interface EntradaAbastecimento {
  veiculoId: number;
  odometroKm: number;
  precoLitro: number;
  litros?: number | undefined;
  combustivel?: Combustivel | undefined;
  tanqueCheio: boolean;
}

/** `litrosMl = round(valor × 10000 ÷ preço)`, só com inteiros; meio arredonda para cima. */
export function derivarLitrosMl(valor: Centavos, precoMilesimos: number): number {
  return Math.floor((valor * 20000 + precoMilesimos) / (2 * precoMilesimos));
}

/** CA-05/CA-06: litros ausentes são derivados; o informado prevalece. A coluna exige litros > 0. */
export function montarAbastecimento(
  e: EntradaAbastecimento,
  ctx: { valor: Centavos; combustivelPadrao: Combustivel },
): DadosAbastecimento {
  return {
    veiculoId: e.veiculoId,
    odometroKm: e.odometroKm,
    precoLitroMilesimos: e.precoLitro,
    litrosMl: e.litros ?? Math.max(1, derivarLitrosMl(ctx.valor, e.precoLitro)),
    combustivel: e.combustivel ?? ctx.combustivelPadrao,
    tanqueCheio: e.tanqueCheio,
  };
}

export interface PontoDoOdometro {
  data: DataCivil;
  odometroKm: number;
}

/**
 * RN-VEI-04: ordenados por (data, odômetro), o odômetro precisa crescer estritamente. `anterior` é o
 * último ponto com chave <= a do novo e `proximo` o primeiro com chave maior; igual ao anterior também falha.
 */
export function verificarOdometro(
  novo: PontoDoOdometro,
  vizinhos: { anterior: PontoDoOdometro | null; proximo: PontoDoOdometro | null },
): Result<void> {
  const { anterior, proximo } = vizinhos;
  const antesOk = anterior === null || anterior.odometroKm < novo.odometroKm;
  const depoisOk = proximo === null || proximo.odometroKm > novo.odometroKm;
  if (antesOk && depoisOk) return ok(undefined);
  return falha(odometroIncoerente(anterior?.odometroKm ?? null, proximo?.odometroKm ?? null));
}
