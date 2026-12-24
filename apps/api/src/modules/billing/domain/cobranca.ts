import type { Centavos } from '../../../shared-kernel';

export type MeioDeCobranca = 'CARTAO' | 'PIX' | 'MANUAL';
export type StatusDaCobranca = 'PENDENTE' | 'PAGA' | 'RECUSADA' | 'EXPIRADA' | 'ESTORNADA' | 'CONTESTADA';
/** Por que uma cobrança precisa de conferência humana (RN-COB-05); vira alerta no painel. */
export type Divergencia = 'VALOR' | 'STATUS_DESCONHECIDO' | 'CONTA_EXCLUIDA' | 'ASSINATURA_ENCERRADA';

export interface Cobranca {
  readonly id: number;
  /** Id público, enviado ao gateway. */
  readonly referencia: string;
  /** `null` = conta excluída; o registro fica (decisão 16). */
  readonly usuarioId: number | null;
  readonly planoId: number;
  readonly planoNome: string;
  readonly assinaturaGatewayId: number | null;
  readonly valor: Centavos;
  readonly meio: MeioDeCobranca;
  readonly status: StatusDaCobranca;
  readonly pagoEm: Date | null;
  readonly periodoInicio: Date | null;
  readonly periodoFim: Date | null;
  readonly carenciaDias: number | null;
  readonly toleranciaDias: number | null;
  readonly inicioMinimo: Date | null;
  readonly gatewayPagamentoId: string | null;
  readonly versaoGateway: Date | null;
  readonly link: string | null;
  readonly expiraEm: Date | null;
  readonly divergencia: Divergencia | null;
  readonly observacao: string | null;
  readonly criadoEm: Date;
}

export type StatusDaAssinaturaNoGateway = 'PENDENTE' | 'AUTORIZADA' | 'PAUSADA' | 'CANCELADA' | 'EXPIRADA';

export interface AssinaturaGateway {
  readonly id: number;
  readonly referencia: string;
  readonly usuarioId: number | null;
  readonly planoId: number;
  readonly preapprovalId: string | null;
  readonly valor: Centavos;
  readonly status: StatusDaAssinaturaNoGateway;
  readonly link: string | null;
  readonly criadoEm: Date;
  readonly expiraEm: Date | null;
  readonly versaoGateway: Date | null;
  /** Quando a pessoa, o admin ou a rotina a encerrou aqui. */
  readonly canceladaEm: Date | null;
}

export interface ConfiguracaoDeCobranca {
  readonly vendaAtiva: boolean;
  readonly diasTeste: number;
  readonly planoTesteId: number | null;
  readonly diasCarencia: number;
  readonly atualizadoEm: Date;
}

export interface Cupom {
  readonly id: number;
  readonly codigo: string;
  readonly dias: number;
  readonly validoAte: Date | null;
  readonly maxUsos: number | null;
  readonly usos: number;
  readonly ativo: boolean;
  readonly criadoEm: Date;
}
