import type { Centavos } from '../../../shared-kernel';
import type { StatusDaAssinaturaNoGateway } from './cobranca';

export type StatusDoPagamento =
  | 'PENDENTE'
  | 'APROVADO'
  | 'RECUSADO'
  | 'CANCELADO'
  | 'ESTORNADO'
  /** Contestação perdida: o dinheiro voltou a quem pagou. */
  | 'CONTESTADO'
  /** Contestação ainda em análise: pode ser revertida. */
  | 'EM_DISPUTA'
  | 'DESCONHECIDO';

/** Só o que a cobrança precisa: o resto da resposta do gateway (pagador, cartão) nem é lido (RN-COB-09). */
export type PagamentoNoGateway = {
  id: string;
  status: StatusDoPagamento;
  valor: Centavos;
  moeda: string;
  referencia: string | null;
  aprovadoEm: Date | null;
  atualizadoEm: Date;
};

export type AssinaturaNoGateway = {
  id: string;
  status: Exclude<StatusDaAssinaturaNoGateway, 'EXPIRADA'> | 'DESCONHECIDA';
  valor: Centavos;
  moeda: string;
  referencia: string | null;
  atualizadaEm: Date;
};

/** Cobrança mensal que o gateway faz de uma assinatura; `pagamentoId` nulo = ainda não tentou. */
export type FaturaDaAssinatura = { id: string; assinaturaId: string; pagamentoId: string | null };

/** ADR-20: o domínio não conhece o Mercado Pago. `null` nas consultas = o recurso não existe lá. */
export interface GatewayDePagamento {
  criarAssinatura(d: {
    referencia: string;
    descricao: string;
    valor: Centavos;
    emailPagador: string;
  }): Promise<{ id: string; link: string }>;
  criarCheckoutPix(d: {
    referencia: string;
    descricao: string;
    valor: Centavos;
    expiraEm: Date;
  }): Promise<{ link: string }>;
  consultarPagamento(id: string): Promise<PagamentoNoGateway | null>;
  consultarAssinatura(id: string): Promise<AssinaturaNoGateway | null>;
  consultarFatura(id: string): Promise<FaturaDaAssinatura | null>;
  pagamentosDaReferencia(referencia: string): Promise<PagamentoNoGateway[]>;
  faturasDaAssinatura(assinaturaId: string): Promise<FaturaDaAssinatura[]>;
  cancelarAssinatura(id: string): Promise<void>;
  reembolsar(pagamentoId: string, chave: string): Promise<void>;
}

/** Falha ao falar com o gateway. A mensagem é só o tipo do erro: pode ir ao log e à coluna `erro` (RN-COB-09). */
export class FalhaNoGateway extends Error {
  override readonly name = 'FalhaNoGateway';
}
