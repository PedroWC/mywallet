import type { FuncionalidadesDto, LimitesDto } from '../identity';

export type MeioDeCobrancaDto = 'CARTAO' | 'PIX' | 'MANUAL';
export type StatusDaCobrancaDto = 'PENDENTE' | 'PAGA' | 'RECUSADA' | 'EXPIRADA' | 'ESTORNADA' | 'CONTESTADA';
/** D-13: o que falta para vender. */
export type CondicaoDeVendaDto = 'GATEWAY' | 'SMTP' | 'TERMOS' | 'FORNECEDOR' | 'PLANO_PADRAO' | 'PRECO';

export interface FornecedorDto {
  nome: string;
  documento: string;
  endereco: string;
  contato: string;
}

export interface PlanoPublicoDto {
  id: string;
  nome: string;
  /** `null` = o plano gratuito, para onde a conta volta. */
  precoMensalCentavos: number | null;
  limites: LimitesDto;
  funcionalidades: FuncionalidadesDto;
}

/** `GET /planos` (pública). Com a venda desligada, `planos` vem vazio e nada de preço aparece (CA-X03). */
export interface PlanosPublicosDto {
  vendaAtiva: boolean;
  /** `null` = conta nova não ganha teste. */
  diasTeste: number | null;
  planos: PlanoPublicoDto[];
  fornecedor: FornecedorDto | null;
}

export interface ContratacaoDto {
  meio: 'CARTAO' | 'PIX';
  /** Página do Mercado Pago onde a pessoa paga. */
  link: string;
  expiraEm: string;
}

/** `aguardando`: há pagamento iniciado e ainda não confirmado. */
export interface PagamentoEmConferenciaDto {
  aguardando: boolean;
}

export interface CobrancaDto {
  id: string;
  plano: string;
  meio: MeioDeCobrancaDto;
  status: StatusDaCobrancaDto;
  valorCentavos: number;
  criadoEm: string;
  pagoEm: string | null;
  periodoInicio: string | null;
  periodoFim: string | null;
  /** Só na pendente que ainda pode ser paga. */
  link: string | null;
}

/** `proximo`: valor de `antesDe` da próxima página; `null` = acabou. */
export interface PaginaDeCobrancasDto<T = CobrancaDto> {
  itens: T[];
  proximo: string | null;
}

/** O admin vê a cobrança do serviço, nunca as finanças da pessoa (D-13). */
export interface CobrancaAdminDto extends CobrancaDto {
  /** `null` = conta excluída. */
  usuario: { id: string; nome: string } | null;
  observacao: string | null;
  divergencia: 'VALOR' | 'STATUS_DESCONHECIDO' | 'CONTA_EXCLUIDA' | 'ASSINATURA_ENCERRADA' | null;
}

export interface ConfiguracaoCobrancaDto {
  vendaAtiva: boolean;
  /** Ligada e com todas as condições: é o que vale. */
  vendaEfetiva: boolean;
  diasTeste: number;
  planoTesteId: string | null;
  diasCarencia: number;
  faltas: CondicaoDeVendaDto[];
  atualizadoEm: string;
}

export interface CupomDto {
  id: string;
  codigo: string;
  dias: number;
  validoAte: string | null;
  maxUsos: number | null;
  usos: number;
  ativo: boolean;
}
