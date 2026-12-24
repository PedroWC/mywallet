import type { Relogio } from '../../src/shared-kernel';

type Json = Record<string, unknown>;
type Pagamento = Json & { id: number; status: string; external_reference: string | null };
type Assinatura = Json & { id: string; status: string; external_reference: string };
type Fatura = { id: number; preapproval_id: string; status: string; payment: { id: number; status: string } };
type Preferencia = { id: string; external_reference: string; valor: number; corpo: Json };

/** Dados que o Mercado Pago devolve de verdade e que nunca podem aparecer aqui (CA-S01, RN-COB-09). */
export const DADOS_DO_PAGADOR = {
  cartao: '503143',
  titular: 'TITULAR DO CARTAO',
  email: 'pagador@gateway.dev',
};
export const TOKEN_FALSO = 'token-do-gateway-falso';

/**
 * Mercado Pago falso em 127.0.0.1, só com o que a cobrança usa (ADR-20) e no formato da documentação. Serve à
 * integração, que o controla pelos métodos, e ao e2e, que paga pela página dele.
 */
export function iniciarMercadoPagoFalso(relogio: Pick<Relogio, 'agora'>, porta = 0) {
  const pagamentos = new Map<number, Pagamento>();
  const assinaturas = new Map<string, Assinatura>();
  const faturas = new Map<number, Fatura>();
  const preferencias = new Map<string, Preferencia>();
  const porChave = new Map<string, Json>();
  const pedidos: { metodo: string; caminho: string; chave: string | null; corpo: Json | null }[] = [];
  const reembolsos: { pagamentoId: number; chave: string | null }[] = [];
  const escondidos = new Set<number>();
  const congelados = new Map<number, Pagamento>();
  /** Ids únicos entre instâncias: o banco dos testes é um só, e os ids do gateway têm chave única nele. */
  let serie = Math.floor(performance.timeOrigin + performance.now()) * 100;
  let estado: 'ok' | 'fora' | 'mudo' = 'ok';
  /** Sempre crescente, mesmo com o relógio do teste parado. */
  let tique = 0;
  const instante = () => new Date(relogio.agora().getTime() + ++tique).toISOString();
  const id = () => ++serie;

  const criarPagamento = (d: { referencia: string | null; valor: number; tipo: string; status: string }) => {
    const p: Pagamento = {
      id: id(),
      status: d.status,
      status_detail: 'accredited',
      transaction_amount: d.valor,
      currency_id: 'BRL',
      external_reference: d.referencia,
      payment_type_id: d.tipo,
      date_approved: d.status === 'approved' ? instante() : null,
      date_last_updated: instante(),
      payer: { email: DADOS_DO_PAGADOR.email },
      card: { first_six_digits: DADOS_DO_PAGADOR.cartao, cardholder: { name: DADOS_DO_PAGADOR.titular } },
    };
    pagamentos.set(p.id, p);
    return p;
  };

  const falso = {
    pedidos,
    reembolsos,
    assinaturas,
    preferencias,
    url: '',
    situacao(nova: typeof estado) {
      estado = nova;
    },
    /** A pessoa paga (ou tenta pagar) o Pix da referência. */
    pagarPix(referencia: string, d: { valor?: number; status?: string } = {}) {
      const pref = [...preferencias.values()].find((p) => p.external_reference === referencia);
      return criarPagamento({
        referencia,
        valor: d.valor ?? pref?.valor ?? 0,
        tipo: 'bank_transfer',
        status: d.status ?? 'approved',
      });
    },
    /** A pessoa autoriza o cartão na página do gateway. */
    autorizar(assinaturaId: string) {
      Object.assign(assinaturas.get(assinaturaId) as Assinatura, {
        status: 'authorized',
        last_modified: instante(),
      });
    },
    /** O gateway cobra um mês do cartão. */
    cobrarCartao(assinaturaId: string, d: { valor?: number; status?: string } = {}) {
      const a = assinaturas.get(assinaturaId) as Assinatura;
      const { transaction_amount } = a.auto_recurring as { transaction_amount: number };
      const pagamento = criarPagamento({
        referencia: a.external_reference,
        valor: d.valor ?? transaction_amount,
        tipo: 'credit_card',
        status: d.status ?? 'approved',
      });
      const fatura = {
        id: id(),
        preapproval_id: assinaturaId,
        status: 'processed',
        payment: { id: pagamento.id, status: pagamento.status },
      };
      faturas.set(fatura.id, fatura);
      return { pagamento, fatura };
    },
    mudarPagamento(pagamentoId: number, dados: Json) {
      Object.assign(pagamentos.get(pagamentoId) as Pagamento, { date_last_updated: instante() }, dados);
    },
    mudarAssinatura(assinaturaId: string, dados: Json) {
      Object.assign(assinaturas.get(assinaturaId) as Assinatura, { last_modified: instante() }, dados);
    },
    /** A próxima consulta a este pagamento devolve o estado de agora, mesmo que ele mude antes (CA-W03). */
    congelar(pagamentoId: number) {
      congelados.set(pagamentoId, { ...(pagamentos.get(pagamentoId) as Pagamento) });
    },
    /** Atraso do gateway: o aviso chegou antes de o pagamento poder ser consultado. */
    esconder: (pagamentoId: number) => void escondidos.add(pagamentoId),
    mostrar: (pagamentoId: number) => void escondidos.delete(pagamentoId),
    parar: () => servidor.stop(true),
  };

  const json = (corpo: unknown, status = 200) => Response.json(corpo, { status });
  const naoAchou = () => json({ message: 'not found' }, 404);

  const servidor = Bun.serve({
    port: porta,
    hostname: '127.0.0.1',
    async fetch(req) {
      const url = new URL(req.url);
      const pagina = url.pathname.match(/^\/pagar\/(.+)$/)?.[1];
      if (pagina) return paginaDePagamento(req, pagina);

      const chave = req.headers.get('x-idempotency-key');
      const texto = await req.text();
      const corpo = texto ? (JSON.parse(texto) as Json) : null;
      pedidos.push({ metodo: req.method, caminho: url.pathname, chave, corpo });
      if (estado === 'fora') return json({ message: `erro com ${DADOS_DO_PAGADOR.email}` }, 503);
      if (estado === 'mudo') return new Promise<Response>(() => {});
      if (req.headers.get('authorization') !== `Bearer ${TOKEN_FALSO}`) return json({}, 401);
      return responder(req.method, url, chave, corpo);
    },
  });
  falso.url = `http://127.0.0.1:${servidor.port}`;

  function responder(metodo: string, url: URL, chave: string | null, corpo: Json | null): Response {
    const partes = url.pathname.split('/').filter(Boolean);
    const rota = `${metodo} /${partes.join('/')}`;
    const repetida = chave ? porChave.get(chave) : undefined;
    if (rota === 'POST /preapproval') {
      if (repetida) return json(repetida, 201);
      const novo = `pre${id()}`;
      const a = {
        ...corpo,
        id: novo,
        status: 'pending',
        last_modified: instante(),
        init_point: `${falso.url}/pagar/${novo}`,
      } as unknown as Assinatura;
      assinaturas.set(novo, a);
      if (chave) porChave.set(chave, a);
      return json(a, 201);
    }
    if (rota === 'POST /checkout/preferences') {
      if (repetida) return json(repetida, 201);
      const novo = `pref${id()}`;
      const [item] = (corpo as { items: { unit_price: number }[] }).items;
      const p = { id: novo, init_point: `${falso.url}/pagar/${novo}` };
      preferencias.set(novo, {
        id: novo,
        external_reference: String(corpo?.external_reference),
        valor: item?.unit_price as number,
        corpo: corpo as Json,
      });
      if (chave) porChave.set(chave, p);
      return json(p, 201);
    }
    if (rota === 'GET /v1/payments/search') {
      const ref = url.searchParams.get('external_reference');
      return json({
        results: [...pagamentos.values()].filter((p) => p.external_reference === ref).reverse(),
      });
    }
    if (rota === 'GET /authorized_payments/search') {
      const a = url.searchParams.get('preapproval_id');
      return json({ results: [...faturas.values()].filter((f) => f.preapproval_id === a).reverse() });
    }
    if (partes[0] === 'authorized_payments') {
      const f = faturas.get(Number(partes[1]));
      return f ? json(f) : naoAchou();
    }
    if (partes[0] === 'preapproval') {
      const a = assinaturas.get(partes[1] ?? '');
      if (!a) return naoAchou();
      if (metodo === 'PUT') {
        if (a.status === 'cancelled') return json({ message: 'already cancelled' }, 400);
        Object.assign(a, corpo, { last_modified: instante() });
      }
      return json(a);
    }
    if (partes[0] === 'v1' && partes[1] === 'payments') {
      const n = Number(partes[2]);
      const p = pagamentos.get(n);
      if (!p || escondidos.has(n)) return naoAchou();
      if (metodo === 'POST' && partes[3] === 'refunds') {
        if (p.status === 'refunded') return json({ message: 'already refunded' }, 400);
        reembolsos.push({ pagamentoId: n, chave });
        Object.assign(p, { status: 'refunded', date_last_updated: instante() });
        return json({ id: id() }, 201);
      }
      const antigo = congelados.get(n);
      congelados.delete(n);
      return json(antigo ?? p);
    }
    return naoAchou();
  }

  /** Página do e2e: um botão que paga e volta ao app, como a do gateway. */
  async function paginaDePagamento(req: Request, alvo: string): Promise<Response> {
    const pref = preferencias.get(alvo);
    const a = assinaturas.get(alvo);
    if (!pref && !a) return naoAchou();
    if (req.method === 'POST') {
      if (pref) falso.pagarPix(pref.external_reference);
      else {
        falso.autorizar(alvo);
        falso.cobrarCartao(alvo);
      }
      const volta = pref ? (pref.corpo.back_urls as { success: string }).success : String(a?.back_url);
      return Response.redirect(volta, 303);
    }
    return new Response(
      '<!doctype html><html lang="pt-BR"><title>Pagamento de teste</title><h1>Pagamento de teste</h1><form method="post"><button>Pagar</button></form></html>',
      { headers: { 'content-type': 'text/html; charset=utf-8' } },
    );
  }

  return falso;
}

export type MercadoPagoFalso = ReturnType<typeof iniciarMercadoPagoFalso>;
