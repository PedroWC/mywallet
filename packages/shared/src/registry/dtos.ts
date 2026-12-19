import type { ConvencaoCompetencia } from '../competencia';

export type TipoMeio = 'CREDITO' | 'DEBITO' | 'PIX' | 'DINHEIRO' | 'OUTRO';
export type Emissor = 'C6' | 'PICPAY' | 'MERCADO_PAGO' | 'GENERICO';
export type GrupoOrcamento = 'NECESSIDADES' | 'DESEJOS' | 'POUPANCA_DIVIDAS';

export interface MeioPagamentoDto {
  id: number;
  nome: string;
  tipo: TipoMeio;
  diaFechamento: number | null;
  diaVencimento: number | null;
  emissor: Emissor | null;
  ativo: boolean;
}

export interface ResponsavelDto {
  id: number;
  nome: string;
  titular: boolean;
  ativo: boolean;
}

export interface CategoriaDto {
  id: number;
  nome: string;
  grupoOrcamento: GrupoOrcamento | null;
  ativo: boolean;
}

export interface PreferenciasDto {
  toleranciaDias: number;
  fuso: string;
  modoOrcamento: boolean;
  incluirTerceirosNoSaldo: boolean;
  usarLlm: boolean;
  convencaoCompetencia: ConvencaoCompetencia;
  pctNecessidades: number;
  pctDesejos: number;
  pctPoupanca: number;
}
