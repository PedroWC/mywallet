import type { Centavos } from '../dinheiro';
import type { PaginaDto } from '../identity/dtos';
import type { Combustivel, GrupoOrcamento } from '../registry/dtos';

export type TipoLancamento = 'DESPESA' | 'RECEITA' | 'ESTORNO' | 'APORTE_RESERVA';

/** Preço em milésimos de real e litros em mililitros: inteiros, sem ponto flutuante (ADR-03). */
export interface AbastecimentoDto {
  veiculo: { id: number; nome: string };
  odometroKm: number;
  precoLitro: number;
  litros: number;
  combustivel: Combustivel;
  tanqueCheio: boolean;
}

/** Unidades inteiras, sem ponto flutuante: centavos, milésimos de real, mililitros, km e km/l × 100. */
export interface TotaisVeiculoDto {
  abastecimentos: number;
  gasto: Centavos;
  litrosMl: number;
  kmRodados: number;
  /** `null` = dados insuficientes (RN-VEI-07), nunca zero. */
  consumo: { km: number; litrosMl: number; kmPorLitroCentesimos: number; segmentos: number } | null;
  precoMedioLitroMilesimos: number | null;
  custoPorKmMilesimos: number | null;
}

export interface EstatisticasVeiculoDto {
  veiculo: { id: number; nome: string };
  periodo: { de: string; ate: string; agrupar: 'mes' | 'trimestre' | 'ano' };
  totais: TotaisVeiculoDto;
  serie: (TotaisVeiculoDto & { periodo: string })[];
  segmentos: {
    lancamentoId: number;
    dataFim: string;
    km: number;
    litrosMl: number;
    combustivel: Combustivel;
    /** `null` quando os dois tanques cheios são de combustíveis diferentes. */
    kmPorLitroCentesimos: number | null;
  }[];
  abastecimentos: {
    lancamentoId: number;
    data: string;
    odometroKm: number;
    litrosMl: number;
    valor: Centavos;
    combustivel: Combustivel;
    tanqueCheio: boolean;
    kmDesdeAnterior: number | null;
    kmPorLitroCentesimos: number | null;
  }[];
}

export interface LancamentoDto {
  id: number;
  tipo: TipoLancamento;
  data: string;
  competencia: string;
  competenciaManual: boolean;
  estabelecimento: string;
  observacao: string | null;
  valor: Centavos;
  /** Nulo só no aporte à reserva (RN-RES-07). */
  meioPagamento: { id: number; nome: string } | null;
  responsavel: { id: number; nome: string; titular: boolean };
  categoria: { id: number; nome: string; grupoOrcamento: GrupoOrcamento | null } | null;
  pagoComReserva: boolean;
  aConfirmar: boolean;
  conferido: boolean;
  emFaturaFechada: boolean;
  recorrenciaId: number | null;
  parcela: { parcelamentoId: number; numero: number; total: number } | null;
  /** #10: partes por responsável; vazia quando o lançamento não é dividido. A soma é `valor`. */
  divisao: { responsavelId: number; nome: string; valor: Centavos }[];
  /** #8: etiquetas do lançamento, em ordem alfabética. */
  etiquetas: { id: number; nome: string }[];
  /** Só em despesa de combustível com veículo escolhido; `null` nos demais (RN-VEI-02). */
  abastecimento: AbastecimentoDto | null;
  /** `APP` = digitado no app; `AGENTE` = criado por token de API. */
  origem: 'APP' | 'AGENTE';
  criadoEm: string;
}

/** `GET /agente/cadastros`: só cadastros ativos do dono do token, mais os padrões do formulário. */
export interface CadastrosAgenteDto {
  meios: { id: number; nome: string; tipo: string }[];
  responsaveis: { id: number; nome: string; titular: boolean }[];
  categorias: { id: number; nome: string; combustivel: boolean }[];
  veiculos: { id: number; nome: string; combustivelPadrao: Combustivel }[];
  padroes: { meioPagamentoId: number | null; responsavelId: number | null; hoje: string };
}

export interface PaginaLancamentosDto extends PaginaDto<LancamentoDto> {
  totais: { saidas: Centavos; entradas: Centavos; liquido: Centavos };
}

export interface SugestaoEstabelecimentoDto {
  estabelecimento: string;
  tipo: TipoLancamento;
  meioPagamentoId: number | null;
  responsavelId: number | null;
  categoriaId: number | null;
}

export interface PadroesLancamentoDto {
  meioPagamentoId: number | null;
  responsavelId: number | null;
  hoje: string;
}
