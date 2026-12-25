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

export type Combustivel = 'GASOLINA' | 'ETANOL' | 'DIESEL' | 'GNV' | 'OUTRO';

export interface CategoriaDto {
  id: number;
  nome: string;
  grupoOrcamento: GrupoOrcamento | null;
  /** Marca a categoria de combustível: o formulário oferece o bloco de abastecimento (funcionalidade 8). */
  combustivel: boolean;
  ativo: boolean;
}

export interface VeiculoDto {
  id: number;
  nome: string;
  combustivelPadrao: Combustivel;
  ativo: boolean;
}

export interface PreferenciasDto {
  toleranciaDias: number;
  fuso: string;
  modoOrcamento: boolean;
  incluirTerceirosNoSaldo: boolean;
  usarLlm: boolean;
  convencaoCompetencia: ConvencaoCompetencia;
  /** RN-TET-01: recurso opcional, nasce desligado. */
  tetoPorCategoria: boolean;
  pctNecessidades: number;
  pctDesejos: number;
  pctPoupanca: number;
  /** RN-LEM-01: lembretes de vencimento por e-mail, desligados até a pessoa ligar. */
  lembrarFaturas: boolean;
  lembrarFixos: boolean;
  /** Só leitura: há envio de e-mail neste servidor. */
  lembretesDisponiveis: boolean;
}
