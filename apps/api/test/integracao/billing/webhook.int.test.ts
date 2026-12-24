import { afterEach, describe, expect, test } from 'bun:test';
import { montarVenda, restaurarCobranca } from '../../support/billing';
import { DADOS_DO_PAGADOR, TOKEN_FALSO } from '../../support/mercado-pago-falso';
import { consultar, executar, obterBancoDeTeste } from '../../support/postgres';

const MINUTO = 60_000;
const DIA = 24 * 60 * MINUTO;

describe('T2-O7 webhook, fila e conferência (C2, RN-COB-04 a 06)', () => {
  let parar = () => {};
  const montar = async (o?: Parameters<typeof montarVenda>[0]) => {
    const m = await montarVenda(o);
    parar = () => void m.mp.parar();
    return m;
  };
  type Montagem = Awaited<ReturnType<typeof montar>>;
  afterEach(async () => {
    parar();
    await restaurarCobranca((await obterBancoDeTeste()).pool);
  });
  /** Pix pedido e pago no gateway, sem aviso ainda. */
  const pixPago = async (m: Montagem, d: Parameters<Montagem['mp']['pagarPix']>[1] = {}) => {
    const u = await m.pessoa();
    await m.contratar(u, 'PIX');
    const [c] = await m.cobrancas(u);
    return { u, p: m.mp.pagarPix(c?.REFERENCIA as string, d) };
  };

  test('T2-O7 CA-W01: assinatura ausente, errada ou de outro recurso é 401, sem gravar nada', async () => {
    const m = await montar();
    const { p } = await pixPago(m);
    const outra = `ts=1,v1=${'a'.repeat(64)}`;
    for (const assinatura of [null, '', 'v1=x', outra]) {
      expect((await m.avisar('payment', p.id, { assinatura })).status).toBe(401);
    }
    expect((await m.avisar('payment', '../../v1/customers')).status).toBe(401);
    expect(await m.eventos()).toHaveLength(0);
    expect(m.mp.pedidos.filter((x) => x.metodo === 'GET')).toHaveLength(0);
  });

  test('T2-O7 CA-W01: tipo que não tratamos é aceito e descartado', async () => {
    const m = await montar();
    expect((await m.avisar('merchant_order', 1)).status).toBe(200);
    expect(await m.eventos()).toHaveLength(0);
  });

  test('T2-O7 CA-W02: o mesmo aviso 3 vezes, junto e depois, dá um mês só', async () => {
    const m = await montar();
    const { u, p } = await pixPago(m);
    await Promise.all([1, 2, 3].map(() => m.avisar('payment', p.id)));
    await m.fila();
    await m.avisarEProcessar('payment', p.id);
    expect((await m.cobrancas(u)).map((c) => c.STATUS)).toEqual(['PAGA']);
    const conta = await m.conta(u);
    expect(conta).toMatchObject({ PLANO: 'PESSOAL', ORIGEM: 'PAGA' });
    expect(conta.PAGO_ATE?.toISOString().slice(0, 10)).toBe('2026-04-10');
    const avisos = await consultar(
      m.pool,
      "SELECT tipo FROM aviso_cobranca WHERE usuario_id = :u AND tipo LIKE 'PAGAMENTO_CONFIRMADO%'",
      { u: u.id },
    );
    expect(avisos).toHaveLength(1);
  });

  test('T2-O7 CA-W02: os dois avisos do cartão (pagamento e fatura) contam um mês', async () => {
    const m = await montar();
    const u = await m.pessoa();
    const { id, pagamento } = await m.assinarNoCartao(u);
    await m.avisarEProcessar('payment', pagamento.id);
    expect((await m.cobrancas(u)).map((c) => [c.MEIO, c.STATUS])).toEqual([['CARTAO', 'PAGA']]);
    expect((await m.assinaturas(u))[0]).toMatchObject({ STATUS: 'AUTORIZADA', PREAPPROVAL_ID: id });

    m.relogio.avancar(31 * DIA);
    await m.avisarEProcessar('subscription_authorized_payment', m.mp.cobrarCartao(id).fatura.id);
    expect((await m.conta(u)).PAGO_ATE?.toISOString().slice(0, 10)).toBe('2026-05-10');
  });

  test('T2-O7 CA-W03: a consulta antiga que chega depois não desfaz a mais nova', async () => {
    const m = await montar();
    const { u, p } = await pixPago(m);
    m.mp.congelar(p.id);
    m.mp.mudarPagamento(p.id, { status: 'refunded' });
    const antigo = await m.avisar('payment', p.id);
    expect(antigo.status).toBe(200);
    await m.fila();
    await m.avisarEProcessar('payment', p.id);
    expect((await m.cobrancas(u)).map((c) => c.STATUS)).toEqual(['ESTORNADA']);

    m.mp.mudarPagamento(p.id, { status: 'approved', date_last_updated: '2026-03-10T15:00:00.000Z' });
    await m.avisarEProcessar('payment', p.id);
    expect((await m.cobrancas(u)).map((c) => c.STATUS)).toEqual(['ESTORNADA']);
    expect((await m.conta(u)).PLANO).toBe('GRATUITO');
  });

  test('T2-O7 CA-W04: o corpo do aviso não decide nada', async () => {
    const m = await montar();
    const { u, p } = await pixPago(m, { status: 'pending' });
    const corpo = { status: 'approved', transaction_amount: 9999, data: { id: '1' } };
    expect((await m.avisar('payment', p.id, { corpo })).status).toBe(200);
    await m.fila();
    expect((await m.cobrancas(u)).map((c) => c.STATUS)).toEqual(['PENDENTE']);
    expect((await m.conta(u)).PLANO).toBe('GRATUITO');
  });

  for (const [caso, dados, alerta] of [
    ['valor menor', { transaction_amount: 0.01 }, 'VALOR'],
    ['outra moeda', { currency_id: 'ARS' }, 'VALOR'],
    ['situação desconhecida', { status: 'novidade' }, 'STATUS_DESCONHECIDO'],
  ] as const) {
    test(`T2-O7 CA-W05: ${caso} não libera acesso e fica marcado para o admin`, async () => {
      const m = await montar();
      const { u, p } = await pixPago(m);
      m.mp.mudarPagamento(p.id, dados);
      await m.avisarEProcessar('payment', p.id);
      await m.avisarEProcessar('payment', p.id);
      expect((await m.cobrancas(u)).map((c) => [c.STATUS, c.DIVERGENCIA])).toEqual([['PENDENTE', alerta]]);
      expect((await m.conta(u)).PLANO).toBe('GRATUITO');
      expect((await m.eventos()).at(-1)?.ERRO).toBe(alerta);
    });
  }

  test('T2-O7 CA-W05: no cartão, valor diferente do combinado não libera, nem no segundo aviso', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.contratar(u, 'CARTAO');
    const id = (await m.assinaturas(u))[0]?.PREAPPROVAL_ID as string;
    m.mp.autorizar(id);
    const { fatura, pagamento } = m.mp.cobrarCartao(id, { valor: 0.5 });
    await m.avisarEProcessar('subscription_authorized_payment', fatura.id);
    await m.avisarEProcessar('payment', pagamento.id);
    expect((await m.cobrancas(u)).map((c) => c.DIVERGENCIA)).toEqual(['VALOR']);
    expect((await m.conta(u)).PLANO).toBe('GRATUITO');
  });

  test('T2-O7 CA-W05: referência que não é nossa vira alerta, sem cobrança', async () => {
    const m = await montar();
    for (const referencia of ['pedido-de-outra-loja', crypto.randomUUID()]) {
      const p = m.mp.pagarPix(referencia, { valor: 19.9 });
      await m.avisarEProcessar('payment', p.id);
    }
    expect((await m.eventos()).map((e) => e.ERRO)).toEqual([
      'REFERENCIA_DESCONHECIDA',
      'REFERENCIA_DESCONHECIDA',
    ]);
  });

  test('T2-O7 CA-W06: com a API fora, responde 200, espera cada vez mais e aplica quando volta', async () => {
    const m = await montar();
    const { u, p } = await pixPago(m);
    m.mp.situacao('fora');
    expect(await m.avisarEProcessar('payment', p.id)).toBe(200);
    const consultas = () => m.mp.pedidos.filter((x) => x.caminho === `/v1/payments/${p.id}`).length;
    expect((await m.eventos())[0]).toMatchObject({ STATUS: 'FALHOU', ERRO: 'status 503' });
    expect(consultas()).toBe(1);
    m.relogio.avancar(MINUTO);
    await m.fila();
    expect(consultas()).toBe(2);
    m.relogio.avancar(MINUTO);
    await m.fila();
    expect(consultas()).toBe(2);
    m.mp.situacao('ok');
    m.relogio.avancar(MINUTO);
    await m.fila();
    expect((await m.conta(u)).PLANO).toBe('PESSOAL');
    expect((await m.eventos())[0]).toMatchObject({ STATUS: 'PROCESSADO', ERRO: null });
  });

  test('T2-O7 CA-I03: aviso falhando há mais de 1 h, ou pagamento que não pôde ser aplicado, aparece no painel', async () => {
    const m = await montar();
    const quantos = async () => {
      const { atencao } = (await m.como(m.admin, 'GET', '/admin/painel')).corpo as {
        atencao: { codigo: string; quantidade: number }[];
      };
      return atencao.find((a) => a.codigo === 'PAGAMENTO_FALHANDO')?.quantidade ?? 0;
    };
    // Cobranças de outros testes ficam no banco: conta a diferença.
    const antes = await quantos();
    const { p } = await pixPago(m);
    m.mp.situacao('fora');
    await m.avisarEProcessar('payment', p.id);
    expect(await quantos()).toBe(antes);
    m.relogio.avancar(61 * MINUTO);
    expect(await quantos()).toBe(antes + 1);
    m.mp.situacao('ok');
    m.mp.mudarPagamento(p.id, { transaction_amount: 1 });
    await m.fila();
    expect(await quantos()).toBe(antes + 1);
  });

  test('T2-O7 CA-W07: a conferência acha o Pix e o mês do cartão que ninguém avisou', async () => {
    const m = await montar();
    const { u: noPix } = await pixPago(m);
    const noCartao = await m.pessoa();
    await m.contratar(noCartao, 'CARTAO');
    const id = (await m.assinaturas(noCartao))[0]?.PREAPPROVAL_ID as string;
    m.mp.autorizar(id);
    m.mp.cobrarCartao(id);
    await m.modulos.cobranca.conferirTudo();
    for (const u of [noPix, noCartao]) {
      expect(await m.conta(u)).toMatchObject({ PLANO: 'PESSOAL', ORIGEM: 'PAGA' });
    }
    const antes = await m.conta(noCartao);
    await m.modulos.cobranca.conferirTudo();
    expect(await m.conta(noCartao)).toEqual(antes);
  });

  test('T2-O7 CA-W07: na volta do pagamento a pessoa confere só o que é dela', async () => {
    const m = await montar();
    const { u } = await pixPago(m);
    const { u: outra } = await pixPago(m, { status: 'pending' });
    expect((await m.como(u, 'POST', '/eu/assinatura/conferir')).corpo).toEqual({ aguardando: false });
    expect((await m.conta(u)).PLANO).toBe('PESSOAL');
    expect((await m.como(outra, 'POST', '/eu/assinatura/conferir')).corpo).toEqual({ aguardando: true });
    expect((await m.conta(outra)).PLANO).toBe('GRATUITO');
    m.mp.situacao('fora');
    expect((await m.como(outra, 'POST', '/eu/assinatura/conferir')).corpo.code).toBe('GATEWAY_INDISPONIVEL');
    expect((await m.app.request('/api/v1/eu/assinatura/conferir', { method: 'POST' })).status).toBe(401);
  });

  for (const [doGateway, local] of [
    ['refunded', 'ESTORNADA'],
    ['charged_back', 'CONTESTADA'],
  ] as const) {
    test(`T2-O7 CA-W08: ${doGateway} tira o período e avisa a pessoa uma vez`, async () => {
      const m = await montar();
      const u = await m.pessoa();
      const antes = await m.conta(u);
      const p = await m.pagarPix(u);
      m.mp.mudarPagamento(p.id, { status: doGateway });
      await m.avisarEProcessar('payment', p.id);
      await m.avisarEProcessar('payment', p.id);
      expect((await m.cobrancas(u)).map((c) => c.STATUS)).toEqual([local]);
      expect((await m.conta(u)).PLANO).toBe(antes.PLANO);
      const avisos = await consultar(
        m.pool,
        "SELECT tipo FROM aviso_cobranca WHERE usuario_id = :u AND tipo LIKE 'PAGAMENTO_ESTORNADO%'",
        { u: u.id },
      );
      expect(avisos).toHaveLength(1);
    });
  }

  for (const [situacao, no_gateway] of [
    ['refunded', 'cancelled'],
    ['charged_back', 'cancelled'],
    ['in_mediation', 'authorized'],
  ]) {
    test(`T2-O7 CA-W08: mês do cartão em ${situacao} deixa a assinatura ${no_gateway}`, async () => {
      const m = await montar();
      const u = await m.pessoa();
      const { id, pagamento } = await m.assinarNoCartao(u);
      m.mp.mudarPagamento(pagamento.id, { status: situacao });
      await m.avisarEProcessar('payment', pagamento.id);
      expect(m.mp.assinaturas.get(id)?.status).toBe(no_gateway as string);
      expect((await m.conta(u)).PLANO).toBe('GRATUITO');
    });
  }

  test('T2-O7 CA-W08: disputa perdida depois da mediação encerra; estorno de assinatura antiga não toca na nova', async () => {
    const m = await montar();
    const u = await m.pessoa();
    const antiga = await m.assinarNoCartao(u);
    m.mp.mudarPagamento(antiga.pagamento.id, { status: 'in_mediation' });
    await m.avisarEProcessar('payment', antiga.pagamento.id);
    m.mp.mudarPagamento(antiga.pagamento.id, { status: 'charged_back' });
    await m.avisarEProcessar('payment', antiga.pagamento.id);
    expect(m.mp.assinaturas.get(antiga.id)?.status).toBe('cancelled');
    const nova = await m.assinarNoCartao(u);
    m.mp.mudarPagamento(antiga.pagamento.id, { status: 'refunded' });
    await m.avisarEProcessar('payment', antiga.pagamento.id);
    expect(m.mp.assinaturas.get(nova.id)?.status).toBe('authorized');
  });

  test('T2-O7 CA-W06: 404 por atraso do gateway é tentado de novo; o permanente vira alerta', async () => {
    const m = await montar();
    const { u, p } = await pixPago(m);
    m.mp.esconder(p.id);
    await m.avisarEProcessar('payment', p.id);
    expect((await m.eventos())[0]).toMatchObject({ STATUS: 'FALHOU', ERRO: 'RECURSO_INEXISTENTE' });
    m.mp.mostrar(p.id);
    m.relogio.avancar(MINUTO);
    await m.fila();
    expect((await m.conta(u)).PLANO).toBe('PESSOAL');

    await m.avisarEProcessar('payment', 999);
    for (let i = 0; i < 10; i++) {
      m.relogio.avancar(6 * 60 * MINUTO);
      await m.fila();
    }
    expect((await m.eventos()).at(-1)).toMatchObject({ STATUS: 'PROCESSADO', ERRO: 'RECURSO_INEXISTENTE' });
  });

  test('T2-O7 CA-V02: diminuir a carência não quebra a sequência de quem pagou dentro da antiga', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.pagarPix(u);
    const fim = (await m.conta(u)).PAGO_ATE as Date;
    await m.pool.query('UPDATE configuracao_cobranca SET dias_carencia = 0');
    m.relogio.definir(new Date(fim.getTime() + 3 * 86_400_000).toISOString());
    await m.pagarPix(u);
    expect((await m.cobrancas(u)).map((c) => c.PERIODO_INICIO)).toContainEqual(fim);
  });

  test('T2-O7 CA-W08: contestação resolvida a nosso favor devolve o período', async () => {
    const m = await montar();
    const u = await m.pessoa();
    const p = await m.pagarPix(u);
    const pago = await m.conta(u);
    m.mp.mudarPagamento(p.id, { status: 'charged_back' });
    await m.avisarEProcessar('payment', p.id);
    m.mp.mudarPagamento(p.id, { status: 'approved' });
    await m.avisarEProcessar('payment', p.id);
    expect((await m.conta(u)).PAGO_ATE).toEqual(pago.PAGO_ATE as Date);
  });

  test('T2-O7 CA-W09: repetir um aviso capturado, trocando o corpo, não cria linhas nem consulta outro id', async () => {
    const m = await montar();
    const { p } = await pixPago(m);
    for (let i = 0; i < 20; i++) {
      await m.avisar('payment', p.id, { requisicaoId: 'capturado-1', corpo: { data: { id: 900 + i } } });
      await m.fila();
    }
    expect(await m.eventos()).toHaveLength(1);
    const consultados = new Set(m.mp.pedidos.filter((x) => x.metodo === 'GET').map((x) => x.caminho));
    expect([...consultados]).toEqual([`/v1/payments/${p.id}`]);
  });

  test('T2-O7 CA-W10: aprovado de conta já excluída é devolvido uma vez e alerta o admin', async () => {
    const m = await montar();
    const { u, p } = await pixPago(m);
    const r = await m.excluir(u);
    expect(r.status).toBeLessThan(300);
    await m.avisarEProcessar('payment', p.id);
    await m.avisarEProcessar('payment', p.id);
    expect(m.mp.reembolsos.map((x) => x.pagamentoId)).toEqual([p.id]);
    const linhas = await consultar(
      m.pool,
      'SELECT usuario_id, divergencia FROM cobranca WHERE gateway_pagamento_id = :p',
      { p: String(p.id) },
    );
    expect(linhas).toEqual([{ USUARIO_ID: null, DIVERGENCIA: 'CONTA_EXCLUIDA' }]);
    expect((await m.eventos()).some((e) => e.ERRO === 'CONTA_EXCLUIDA')).toBe(true);
  });

  test('T2-O7 CA-W02: o mesmo Pix pago duas vezes são dois meses, cada pagamento com a sua cobrança', async () => {
    const m = await montar();
    const { u, p } = await pixPago(m);
    const [c] = await m.cobrancas(u);
    await m.avisarEProcessar('payment', p.id);
    await m.avisarEProcessar('payment', m.mp.pagarPix(c?.REFERENCIA as string).id);
    expect((await m.cobrancas(u)).map((x) => x.STATUS)).toEqual(['PAGA', 'PAGA']);
    expect((await m.conta(u)).PAGO_ATE?.toISOString().slice(0, 10)).toBe('2026-05-10');
  });

  test('T2-O7 CA-W08: mês recusado no cartão avisa a pessoa e não mexe no acesso', async () => {
    const m = await montar();
    const u = await m.pessoa();
    const { id } = await m.assinarNoCartao(u);
    const antes = await m.conta(u);
    m.relogio.avancar(31 * DIA);
    const { fatura } = m.mp.cobrarCartao(id, { status: 'rejected' });
    await m.avisarEProcessar('subscription_authorized_payment', fatura.id);
    expect((await m.cobrancas(u)).map((c) => c.STATUS)).toEqual(['PAGA', 'RECUSADA']);
    expect((await m.conta(u)).PAGO_ATE).toEqual(antes.PAGO_ATE as Date);
    const [aviso] = await consultar<{ N: number }>(
      m.pool,
      "SELECT count(*)::int AS n FROM aviso_cobranca WHERE usuario_id = :u AND tipo = 'PAGAMENTO_RECUSADO'",
      { u: u.id },
    );
    expect(aviso?.N).toBe(1);
  });

  test('T2-O7 CA-G06: o aviso de uma assinatura que sobrou no gateway não mexe na que vale', async () => {
    const m = await montar();
    const u = await m.pessoa();
    const { id } = await m.assinarNoCartao(u);
    const [local] = await m.assinaturas(u);
    // Dois cliques: o gateway ficou com uma segunda assinatura da mesma referência.
    const sobra = `${id}x`;
    m.mp.assinaturas.set(sobra, { ...m.mp.assinaturas.get(id), id: sobra } as never);
    const intacta = async () => {
      expect(await m.assinaturas(u)).toEqual([local as NonNullable<typeof local>]);
      expect((await m.como(u, 'GET', '/eu/plano')).corpo.renovaSozinho).toBe(true);
    };
    m.mp.mudarAssinatura(sobra, { status: 'authorized' });
    await m.avisarEProcessar('subscription_preapproval', sobra);
    expect(m.mp.assinaturas.get(sobra)?.status).toBe('cancelled');
    await intacta();
    await m.avisarEProcessar('subscription_preapproval', sobra);
    await intacta();
    expect(m.mp.assinaturas.get(id)?.status).toBe('authorized');
  });

  test('T2-O7 CA-S01: token, cartão, pagador e corpo do aviso não chegam ao banco nem às respostas', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.assinarNoCartao(u);
    m.mp.situacao('fora');
    await m.avisar('payment', 77, { corpo: { segredo: 'CORPO-DO-AVISO' } });
    await m.fila();
    const tabelas = ['cobranca', 'assinatura_gateway', 'evento_gateway', 'tarefa_gateway', 'aviso_cobranca'];
    const banco = await Promise.all(
      [...tabelas, 'auditoria'].map((t) => consultar(m.pool, `SELECT t::text AS linha FROM ${t} t`, {})),
    );
    const respostas = await Promise.all([
      m.como(u, 'GET', '/eu/cobrancas'),
      m.como(u, 'GET', '/eu/exportacao'),
      m.como(m.admin, 'GET', '/admin/cobrancas'),
    ]);
    const tudo = JSON.stringify([banco, respostas.map((r) => r.corpo)]);
    const proibidos = [
      ...Object.values(DADOS_DO_PAGADOR),
      TOKEN_FALSO,
      'CORPO-DO-AVISO',
      'pagador@teste.dev',
    ];
    for (const proibido of proibidos) expect(tudo).not.toContain(proibido);
    await executar(m.pool, 'DELETE FROM evento_gateway', {});
  });
});
