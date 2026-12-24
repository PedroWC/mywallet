import { afterEach, describe, expect, test } from 'bun:test';
import { montarVenda, restaurarCobranca } from '../../support/billing';
import { executar, obterBancoDeTeste } from '../../support/postgres';

const HORA = 3_600_000;
const DIA = 24 * HORA;

describe('T2-O7 contratação pelo Mercado Pago (C1, RN-COB-07)', () => {
  let parar = () => {};
  const montar = async (o?: Parameters<typeof montarVenda>[0]) => {
    const m = await montarVenda(o);
    parar = () => void m.mp.parar();
    return m;
  };
  afterEach(async () => {
    parar();
    await restaurarCobranca((await obterBancoDeTeste()).pool);
  });

  test('T2-O7 CA-G01: no cartão devolve o link do gateway e o acesso não muda', async () => {
    const m = await montar();
    const u = await m.pessoa();
    const antes = await m.conta(u);
    const r = await m.contratar(u, 'CARTAO');
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ meio: 'CARTAO', link: expect.stringContaining(`${m.mp.url}/pagar/pre`) });
    expect(await m.conta(u)).toEqual(antes);
    const [a] = await m.assinaturas(u);
    expect(a?.STATUS).toBe('PENDENTE');
    expect(m.mp.pedidos.at(-1)).toMatchObject({
      caminho: '/preapproval',
      chave: a?.REFERENCIA,
      corpo: {
        external_reference: a?.REFERENCIA,
        payer_email: 'pagador@teste.dev',
        back_url: 'https://extrato.teste.dev/mais/plano?retorno=pagamento',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 19.9,
          currency_id: 'BRL',
        },
      },
    });
  });

  test('T2-O7 CA-G01: cartão sem o e-mail do pagador é recusado antes de falar com o gateway', async () => {
    const m = await montar();
    const r = await m.contratar(await m.pessoa(), 'CARTAO', { emailPagador: undefined });
    expect([r.status, r.corpo.code]).toEqual([400, 'ENTRADA_INVALIDA']);
    expect(r.corpo.erros).toMatchObject([{ campo: 'emailPagador' }]);
    expect(m.mp.pedidos).toHaveLength(0);
  });

  test('T2-O7 CA-G02: Pix pedido duas vezes, em seguida ou junto, é um link e uma cobrança', async () => {
    const m = await montar();
    const u = await m.pessoa();
    const juntos = await Promise.all([m.contratar(u, 'PIX'), m.contratar(u, 'PIX')]);
    const depois = await m.contratar(u, 'PIX');
    const links = [...juntos, depois].map((r) => r.corpo.link);
    expect(new Set(links).size).toBe(1);
    expect(depois.corpo.expiraEm).toBe('2026-03-11T15:00:00.000Z');
    expect((await m.cobrancas(u)).map((c) => c.STATUS)).toEqual(['PENDENTE']);
    expect([...m.mp.preferencias.values()][0]?.corpo).toMatchObject({
      payment_methods: { excluded_payment_types: expect.arrayContaining([{ id: 'credit_card' }]) },
      notification_url: 'https://extrato.teste.dev/api/v1/webhooks/mercado-pago',
    });

    m.relogio.avancar(25 * HORA);
    expect((await m.contratar(u, 'PIX')).corpo.link).not.toBe(depois.corpo.link);
    expect((await m.cobrancas(u)).map((c) => c.STATUS)).toEqual(['EXPIRADA', 'PENDENTE']);
  });

  for (const [caso, situacao] of [
    ['fora do ar', 'fora'],
    ['sem responder', 'mudo'],
  ] as const) {
    test(`T2-O7 CA-G03: gateway ${caso}: erro claro, e repetir usa a mesma referência`, async () => {
      const m = await montar({ prazoMs: 200 });
      const u = await m.pessoa();
      for (const meio of ['PIX', 'CARTAO'] as const) {
        m.mp.situacao(situacao);
        const r = await m.contratar(u, meio);
        expect([r.status, r.corpo.code]).toEqual([503, 'GATEWAY_INDISPONIVEL']);
        expect((await m.como(u, 'GET', '/eu')).status).toBe(200);
        const chave = m.mp.pedidos.at(-1)?.chave;
        m.mp.situacao('ok');
        expect((await m.contratar(u, meio)).status).toBe(200);
        expect(m.mp.pedidos.at(-1)?.chave).toBe(chave as string);
      }
      expect(await m.assinaturas(u)).toHaveLength(1);
      expect(await m.cobrancas(u)).toHaveLength(1);
    });
  }

  test('T2-O7 CA-G04: sem o aceite dos termos atuais não contrata', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await executar(m.pool, 'DELETE FROM aceite_termos WHERE usuario_id = :u', { u: u.id });
    const r = await m.contratar(u, 'PIX');
    expect(r.corpo.code).toBe('ACEITE_OBRIGATORIO');
    expect(m.mp.pedidos).toHaveLength(0);
  });

  test('T2-O7 CA-G05: plano sem limite, somente leitura ou cancelada pelo admin não contrata', async () => {
    const m = await montar();
    const [semLimite, leitura, cancelada] = [await m.pessoa(), await m.pessoa(), await m.pessoa()];
    await executar(
      m.pool,
      "UPDATE assinatura SET plano_id = (SELECT id FROM plano WHERE codigo = 'FUNDADOR') WHERE usuario_id = :u",
      { u: semLimite.id },
    );
    await executar(m.pool, "UPDATE assinatura SET status = 'SOMENTE_LEITURA' WHERE usuario_id = :u", {
      u: leitura.id,
    });
    await executar(m.pool, "UPDATE assinatura SET status = 'CANCELADA' WHERE usuario_id = :u", {
      u: cancelada.id,
    });
    for (const u of [semLimite, leitura, cancelada]) {
      const r = await m.contratar(u, 'PIX');
      expect([r.status, r.corpo.code]).toEqual([422, 'CONTRATACAO_RECUSADA']);
    }
  });

  test('T2-O7 CA-G05: com a venda desligada, plano inexistente ou sem preço não contrata', async () => {
    const m = await montar();
    const u = await m.pessoa();
    expect((await m.contratar(u, 'PIX', { planoId: 999_999 })).status).toBeGreaterThanOrEqual(400);
    expect((await m.contratar(u, 'PIX', { planoId: m.planos.gratuito })).status).toBeGreaterThanOrEqual(400);
    await executar(m.pool, 'UPDATE configuracao_cobranca SET venda_ativa = false', {});
    expect((await m.contratar(u, 'PIX')).corpo.code).toBe('VENDA_INDISPONIVEL');
    expect(m.mp.pedidos).toHaveLength(0);
  });

  test('T2-O7 CA-G05: o Pix renova a partir de 10 dias antes do fim', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.pagarPix(u);
    expect((await m.contratar(u, 'PIX')).corpo).toMatchObject({
      code: 'CONTRATACAO_RECUSADA',
      motivo: 'PERIODO_AINDA_PAGO',
    });
    const pagoAte = (await m.conta(u)).PAGO_ATE as Date;
    m.relogio.definir(new Date(pagoAte.getTime() - 9 * DIA).toISOString());
    expect((await m.contratar(u, 'PIX')).status).toBe(200);
  });

  test('T2-O7 CA-G05: com a venda desligada, quem já paga renova o próprio plano no Pix, e só isso', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.pagarPix(u);
    const pagoAte = (await m.conta(u)).PAGO_ATE as Date;
    const renovacao = async () => (await m.como(u, 'GET', '/eu/plano')).corpo.renovacao;
    expect(await renovacao()).toEqual({ planoId: String(m.planos.pessoal), precoMensalCentavos: 1990 });
    await executar(m.pool, 'UPDATE configuracao_cobranca SET venda_ativa = false', {});
    m.relogio.definir(new Date(pagoAte.getTime() + 2 * DIA).toISOString());
    expect((await m.contratar(u, 'CARTAO')).corpo.code).toBe('VENDA_INDISPONIVEL');
    expect((await m.contratar(u, 'PIX')).status).toBe(200);
    m.relogio.definir(new Date(pagoAte.getTime() + 8 * DIA).toISOString());
    expect((await m.contratar(u, 'PIX')).corpo.code).toBe('VENDA_INDISPONIVEL');
    expect(await renovacao()).toBeNull();
  });

  test('COB CA-06: faltando SMTP, quem paga por Pix renova o próprio plano; contratação nova não passa', async () => {
    const m = await montar();
    const [paga, nova] = [await m.pessoa(), await m.pessoa()];
    await m.pagarPix(paga);
    m.relogio.definir(
      new Date(((await m.conta(paga)).PAGO_ATE as Date).getTime() - 5 * 24 * HORA).toISOString(),
    );
    m.mail.disponivel = false;
    expect((await m.contratar(paga, 'PIX')).status).toBe(200);
    for (const [u, meio] of [
      [paga, 'CARTAO'],
      [nova, 'PIX'],
    ] as const) {
      expect((await m.contratar(u, meio)).corpo).toMatchObject({
        code: 'VENDA_INDISPONIVEL',
        faltas: ['SMTP'],
      });
    }
  });

  test('COB CA-07: com o plano padrão sem limites, nem a renovação passa', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.pagarPix(u);
    m.relogio.definir(
      new Date(((await m.conta(u)).PAGO_ATE as Date).getTime() - 5 * 24 * HORA).toISOString(),
    );
    // O FUNDADOR não tem limites. `restaurarCobranca` devolve o padrão.
    await executar(m.pool, 'UPDATE plano SET padrao = false WHERE padrao', {});
    await executar(m.pool, "UPDATE plano SET padrao = true WHERE codigo = 'FUNDADOR'", {});
    expect((await m.contratar(u, 'PIX')).corpo).toMatchObject({
      code: 'VENDA_INDISPONIVEL',
      faltas: ['PLANO_PADRAO'],
    });
  });

  test('T2-O7 CA-G05: quem paga ou testa um plano sem limite também renova e contrata', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.pagarPix(u);
    const [antes] = (await m.pool.query("SELECT limites FROM plano WHERE codigo = 'PESSOAL'")).rows;
    await m.pool.query("UPDATE plano SET limites = '{}' WHERE codigo = 'PESSOAL'");
    try {
      m.relogio.definir((await m.conta(u)).PAGO_ATE?.toISOString() as string);
      expect((await m.contratar(u, 'PIX')).status).toBe(200);
    } finally {
      const limites = typeof antes.limites === 'string' ? antes.limites : JSON.stringify(antes.limites);
      await m.pool.query("UPDATE plano SET limites = $1::jsonb WHERE codigo = 'PESSOAL'", [limites]);
    }
  });

  test('T2-O7 CA-G06: pedir o cartão de novo com outro e-mail troca o checkout e cancela o anterior', async () => {
    const m = await montar();
    const u = await m.pessoa();
    const a = await m.contratar(u, 'CARTAO', { emailPagador: 'errado@teste.dev' });
    const b = await m.contratar(u, 'CARTAO', { emailPagador: 'certo@teste.dev' });
    expect(b.corpo.link).not.toBe(a.corpo.link);
    await m.fila();
    expect([...m.mp.assinaturas.values()].map((x) => [x.payer_email, x.status])).toEqual([
      ['errado@teste.dev', 'cancelled'],
      ['certo@teste.dev', 'pending'],
    ]);
  });

  test('T2-O7 CA-G06: checkout de cartão abandonado não impede contratar de novo, nem cobra depois', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.contratar(u, 'CARTAO');
    const [velha] = await m.assinaturas(u);
    m.relogio.avancar(25 * HORA);
    expect((await m.contratar(u, 'CARTAO')).status).toBe(200);
    const [antiga, nova] = await m.assinaturas(u);
    expect(antiga?.STATUS).not.toBe('PENDENTE');
    expect(nova?.STATUS).toBe('PENDENTE');
    await m.fila();
    expect(m.mp.assinaturas.get(velha?.PREAPPROVAL_ID as string)?.status).toBe('cancelled');
  });

  test('T2-O7 CA-G06: trocar o cartão pelo Pix cancela o checkout de cartão', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.contratar(u, 'CARTAO');
    expect((await m.contratar(u, 'PIX')).status).toBe(200);
    await m.fila();
    expect([...m.mp.assinaturas.values()].map((a) => a.status)).toEqual(['cancelled']);
  });

  for (const reaproveita of [false, true]) {
    test(`COB CA-01: pedir o cartão encerra o Pix aberto${reaproveita ? ', mesmo com o checkout de cartão reaproveitado' : ''}`, async () => {
      const m = await montar();
      const u = await m.pessoa();
      await m.contratar(u, 'PIX');
      if (reaproveita) {
        // Pix e cartão abertos juntos, como a versão anterior deixava.
        await executar(m.pool, "UPDATE cobranca SET status = 'EXPIRADA' WHERE usuario_id = :u", { u: u.id });
        await m.contratar(u, 'CARTAO');
        await executar(m.pool, "UPDATE cobranca SET status = 'PENDENTE' WHERE usuario_id = :u", { u: u.id });
      }
      expect((await m.contratar(u, 'CARTAO')).status).toBe(200);
      expect((await m.cobrancas(u)).map((c) => c.STATUS)).toEqual(['EXPIRADA']);
      expect((await m.assinaturas(u)).filter((a) => a.STATUS === 'PENDENTE')).toHaveLength(1);
    });
  }

  test('COB CA-01: dois cliques em pagar no cartão com o Pix aberto deixam uma assinatura', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.contratar(u, 'PIX');
    await Promise.all([m.contratar(u, 'CARTAO'), m.contratar(u, 'CARTAO')]);
    await m.fila();
    expect([...m.mp.assinaturas.values()].filter((a) => a.status === 'pending')).toHaveLength(1);
    expect((await m.cobrancas(u)).map((c) => c.STATUS)).toEqual(['EXPIRADA']);
  });

  test('COB CA-02: o Pix encerrado que for pago mesmo assim vale um mês', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.contratar(u, 'PIX');
    const [pix] = await m.cobrancas(u);
    await m.contratar(u, 'CARTAO');
    const p = m.mp.pagarPix(pix?.REFERENCIA as string);
    await m.avisarEProcessar('payment', p.id);
    expect((await m.cobrancas(u)).map((c) => c.STATUS)).toEqual(['PAGA']);
    expect((await m.conta(u)).PAGO_ATE?.toISOString().slice(0, 10)).toBe('2026-04-10');
  });

  test('T2-O7 CA-G01: com assinatura ativa no cartão, contratar de novo é recusado', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.assinarNoCartao(u);
    for (const meio of ['CARTAO', 'PIX'] as const) {
      expect((await m.contratar(u, meio)).corpo.code).toBe('ASSINATURA_JA_ATIVA');
    }
  });

  test('T2-O7 CA-G01: sem login é 401, e há limite de tentativas por hora', async () => {
    const m = await montar();
    const r = await m.app.request('/api/v1/eu/assinatura/contratar', { method: 'POST' });
    expect(r.status).toBe(401);
    const u = await m.pessoa();
    const status: number[] = [];
    for (let i = 0; i < 11; i++) status.push((await m.contratar(u, 'PIX')).status);
    expect(status.at(-1)).toBe(429);
    expect(status.slice(0, 10)).toEqual(Array(10).fill(200));
  });
});
