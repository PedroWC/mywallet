import type { Centavos } from '../dinheiro';
import type { PaginaDto } from '../identity/dtos';
import type { GrupoOrcamento } from '../registry/dtos';

export type TipoLancamento = 'DESPESA' | 'RECEITA' | 'ESTORNO' | 'APORTE_RESERVA';

export interface LancamentoDto {
  id: number;
  tipo: TipoLancamento;
  data: string;
  competencia: string;
  competenciaManual: boolean;
  estabelecimento: string;
  observacao: string | null;
  valor: Centavos;
  meioPagamento: { id: number; nome: string };
  responsavel: { id: number; nome: string; titular: boolean };
  categoria: { id: number; nome: string; grupoOrcamento: GrupoOrcamento | null } | null;
  pagoComReserva: boolean;
  aConfirmar: boolean;
  conferido: boolean;
  emFaturaFechada: boolean;
  recorrenciaId: number | null;
  parcela: { parcelamentoId: number; numero: number; total: number } | null;
  /** `APP` = digitado no app; `AGENTE` = criado por token de API. */
  origem: 'APP' | 'AGENTE';
  criadoEm: string;
}

/** `GET /agente/cadastros`: só cadastros ativos do dono do token, mais os padrões do formulário. */
export interface CadastrosAgenteDto {
  meios: { id: number; nome: string; tipo: string }[];
  responsaveis: { id: number; nome: string; titular: boolean }[];
  categorias: { id: number; nome: string }[];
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
