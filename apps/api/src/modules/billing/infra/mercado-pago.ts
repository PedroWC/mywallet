import { z } from 'zod';
import { type Centavos, deDecimal, paraDecimal } from '../../../shared-kernel';
import {
  type AssinaturaNoGateway,
  FalhaNoGateway,
  type FaturaDaAssinatura,
  type GatewayDePagamento,
  type PagamentoNoGateway,
  type StatusDoPagamento,
} from '../domain/gateway';

const URL_API = 'https://api.mercadopago.com';
const PRAZO_MS = 10_000;

const texto = z.union([z.string(), z.number()]).transform(String);
const instante = z
  .string()
  .transform((v) => new Date(v))
  .refine((d) => !Number.isNaN(d.getTime()));
const valor = z.union([z.string(), z.number()]).transform((v) => deDecimal(v));

/** Só os campos usados: o zod descarta o resto (pagador, cartão) antes de qualquer outro código (RN-COB-09). */
const pagamentoSchema = z.object({
  id: texto,
  status: z.string(),
  transaction_amount: valor,
  currency_id: z.string(),
  external_reference: z.string().nullish(),
  date_approved: instante.nullish(),
  date_last_updated: instante,
});
const assinaturaSchema = z.object({
  id: z.string(),
  status: z.string(),
  external_reference: texto.nullish(),
  last_modified: instante,
  auto_recurring: z.object({ transaction_amount: valor, currency_id: z.string() }),
});
const faturaSchema = z.object({
  id: texto,
  preapproval_id: z.string(),
  payment: z.object({ id: texto.nullish() }).nullish(),
});
const linkSchema = z.object({ init_point: z.url({ protocol: /^https?$/ }).max(500) });
const criadaSchema = linkSchema.extend({ id: z.string().min(1).max(64) });
const paginaDe = <T extends z.ZodType>(item: T) => z.object({ results: z.array(item) });

const STATUS_DO_PAGAMENTO: Record<string, StatusDoPagamento> = {
  approved: 'APROVADO',
  pending: 'PENDENTE',
  in_process: 'PENDENTE',
  authorized: 'PENDENTE',
  rejected: 'RECUSADO',
  cancelled: 'CANCELADO',
  refunded: 'ESTORNADO',
  charged_back: 'CONTESTADO',
  in_mediation: 'EM_DISPUTA',
};
const STATUS_DA_ASSINATURA: Record<string, AssinaturaNoGateway['status']> = {
  pending: 'PENDENTE',
  authorized: 'AUTORIZADA',
  paused: 'PAUSADA',
  cancelled: 'CANCELADA',
};

type Opcoes = {
  token: string;
  appUrl: string;
  /** Só nos testes; o padrão é a API real. */
  url?: string;
  prazoMs?: number;
};
type Pedido = { corpo?: unknown; chave?: string; metodo?: 'GET' | 'POST' | 'PUT' };

/**
 * ADR-20: Mercado Pago por `fetch`, sem SDK. Pessoa paga na página dele; nada de cartão passa por aqui. Todo erro
 * vira `FalhaNoGateway` só com o tipo da falha: o corpo da resposta pode ter dado do pagador e nunca é repassado.
 */
export class GatewayMercadoPago implements GatewayDePagamento {
  constructor(private readonly o: Opcoes) {}

  async criarAssinatura(d: { referencia: string; descricao: string; valor: Centavos; emailPagador: string }) {
    const r = await this.exigir('/preapproval', criadaSchema, {
      metodo: 'POST',
      chave: d.referencia,
      corpo: {
        reason: d.descricao.slice(0, 60),
        external_reference: d.referencia,
        payer_email: d.emailPagador,
        back_url: this.retorno,
        status: 'pending',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: emReais(d.valor),
          currency_id: 'BRL',
        },
        ...this.aviso(),
      },
    });
    return { id: r.id, link: r.init_point };
  }

  async criarCheckoutPix(d: { referencia: string; descricao: string; valor: Centavos; expiraEm: Date }) {
    const r = await this.exigir('/checkout/preferences', linkSchema, {
      metodo: 'POST',
      chave: d.referencia,
      corpo: {
        items: [
          {
            id: 'plano',
            title: d.descricao,
            quantity: 1,
            unit_price: emReais(d.valor),
            currency_id: 'BRL',
          },
        ],
        external_reference: d.referencia,
        // `account_money` não pode ser excluído: quem tem saldo no Mercado Pago também paga à vista (V3).
        payment_methods: {
          excluded_payment_types: ['credit_card', 'debit_card', 'prepaid_card', 'ticket', 'atm'].map(
            (id) => ({ id }),
          ),
          installments: 1,
        },
        back_urls: { success: this.retorno, pending: this.retorno, failure: this.retorno },
        ...(this.retorno.startsWith('https://') ? { auto_return: 'approved' } : {}),
        expires: true,
        expiration_date_to: d.expiraEm.toISOString(),
        ...this.aviso(),
      },
    });
    return { link: r.init_point };
  }

  async consultarPagamento(id: string): Promise<PagamentoNoGateway | null> {
    const r = await this.pedir(`/v1/payments/${encodeURIComponent(id)}`, pagamentoSchema);
    return r && paraPagamento(r);
  }

  async consultarAssinatura(id: string): Promise<AssinaturaNoGateway | null> {
    const r = await this.pedir(`/preapproval/${encodeURIComponent(id)}`, assinaturaSchema);
    return (
      r && {
        id: r.id,
        status: STATUS_DA_ASSINATURA[r.status] ?? 'DESCONHECIDA',
        valor: r.auto_recurring.transaction_amount,
        moeda: r.auto_recurring.currency_id,
        referencia: r.external_reference ?? null,
        atualizadaEm: r.last_modified,
      }
    );
  }

  async consultarFatura(id: string): Promise<FaturaDaAssinatura | null> {
    const r = await this.pedir(`/authorized_payments/${encodeURIComponent(id)}`, faturaSchema);
    return r && paraFatura(r);
  }

  async pagamentosDaReferencia(referencia: string): Promise<PagamentoNoGateway[]> {
    const busca = new URLSearchParams({
      sort: 'date_created',
      criteria: 'desc',
      external_reference: referencia,
    });
    const r = await this.exigir(`/v1/payments/search?${busca}`, paginaDe(pagamentoSchema));
    return r.results.map(paraPagamento);
  }

  async faturasDaAssinatura(assinaturaId: string): Promise<FaturaDaAssinatura[]> {
    const busca = new URLSearchParams({ preapproval_id: assinaturaId });
    const r = await this.exigir(`/authorized_payments/search?${busca}`, paginaDe(faturaSchema));
    return r.results.map(paraFatura);
  }

  async cancelarAssinatura(id: string): Promise<void> {
    try {
      await this.pedir(`/preapproval/${encodeURIComponent(id)}`, z.unknown(), {
        metodo: 'PUT',
        corpo: { status: 'cancelled' },
      });
    } catch (erro) {
      // Repetir o cancelamento é recusado: se já está cancelada, o pedido foi atendido.
      if ((await this.consultarAssinatura(id))?.status !== 'CANCELADA') throw erro;
    }
  }

  async reembolsar(pagamentoId: string, chave: string): Promise<void> {
    const caminho = `/v1/payments/${encodeURIComponent(pagamentoId)}/refunds`;
    try {
      await this.exigir(caminho, z.unknown(), { metodo: 'POST', corpo: {}, chave });
    } catch (erro) {
      if ((await this.consultarPagamento(pagamentoId))?.status !== 'ESTORNADO') throw erro;
    }
  }

  private get retorno(): string {
    return new URL('/mais/plano?retorno=pagamento', this.o.appUrl).toString();
  }

  /** O gateway só aceita endereço de aviso em https: fora dele (desenvolvimento), resta a conferência. */
  private aviso(): { notification_url?: string } {
    const url = new URL('/api/v1/webhooks/mercado-pago', this.o.appUrl);
    return url.protocol === 'https:' ? { notification_url: url.toString() } : {};
  }

  private async exigir<T extends z.ZodType>(caminho: string, schema: T, p: Pedido = {}): Promise<z.infer<T>> {
    const r = await this.pedir(caminho, schema, p);
    if (r === null) throw new FalhaNoGateway('status 404');
    return r;
  }

  private async pedir<T extends z.ZodType>(
    caminho: string,
    schema: T,
    p: Pedido = {},
  ): Promise<z.infer<T> | null> {
    let r: Response;
    let corpo: unknown;
    try {
      r = await fetch(`${this.o.url ?? URL_API}${caminho}`, {
        method: p.metodo ?? 'GET',
        headers: {
          Authorization: `Bearer ${this.o.token}`,
          ...(p.corpo === undefined ? {} : { 'content-type': 'application/json' }),
          ...(p.chave ? { 'X-Idempotency-Key': p.chave } : {}),
        },
        ...(p.corpo === undefined ? {} : { body: JSON.stringify(p.corpo) }),
        // Um redirecionamento levaria o token a outro endereço.
        redirect: 'error',
        signal: AbortSignal.timeout(this.o.prazoMs ?? PRAZO_MS),
      });
      if (r.status === 404) return null;
      corpo = r.ok ? await r.json() : null;
    } catch (erro) {
      throw new FalhaNoGateway(
        erro instanceof Error && erro.name === 'TimeoutError' ? 'prazo esgotado' : 'sem resposta',
      );
    }
    if (!r.ok) throw new FalhaNoGateway(`status ${r.status}`);
    const lido = schema.safeParse(corpo);
    if (!lido.success) throw new FalhaNoGateway('resposta fora do formato');
    return lido.data;
  }
}

const emReais = (v: Centavos): number => Number(paraDecimal(v));

const paraPagamento = (r: z.infer<typeof pagamentoSchema>): PagamentoNoGateway => ({
  id: r.id,
  status: STATUS_DO_PAGAMENTO[r.status] ?? 'DESCONHECIDO',
  valor: r.transaction_amount,
  moeda: r.currency_id,
  referencia: r.external_reference ?? null,
  aprovadoEm: r.date_approved ?? null,
  atualizadoEm: r.date_last_updated,
});

const paraFatura = (r: z.infer<typeof faturaSchema>): FaturaDaAssinatura => ({
  id: r.id,
  assinaturaId: r.preapproval_id,
  pagamentoId: r.payment?.id ?? null,
});
