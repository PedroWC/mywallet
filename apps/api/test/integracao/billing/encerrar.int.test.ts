import { afterEach, describe, expect, test } from 'bun:test';
import { configurar, montarVenda, restaurarCobranca } from '../../support/billing';
import { consultar, executar, obterBancoDeTeste } from '../../support/postgres';

const DIA = 86_400_000;

describe('T2-O7 cancelar, desistir e avisos (C3, C4)', () => {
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
  const statusLa = (m: Montagem) => [...m.mp.assinaturas.values()].map((a) => a.status);
  const assuntos = (m: Montagem, u: { email: string }) =>
    m.mail.enviados.filter((e) => e.para === u.email).map((e) => e.assunto);

  test('T2-O7 CA-H02: cancelar encerra no gateway e o acesso vai até o fim pago, sem carência', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.assinarNoCartao(u);
    const { PAGO_ATE } = await m.conta(u);
    for (let i = 0; i < 2; i++) expect((await m.como(u, 'POST', '/eu/assinatura/cancelar')).status).toBe(204);
    await m.fila();
    expect(statusLa(m)).toEqual(['cancelled']);
    expect(await m.conta(u)).toMatchObject({
      PLANO: 'PESSOAL',
      PAGO_ATE: PAGO_ATE as Date,
      FIM_EM: PAGO_ATE as Date,
    });
    const auditoria = await consultar(
      m.pool,
      "SELECT id FROM auditoria WHERE acao = 'RENOVACAO_CANCELADA' AND ator_id = :u",
      { u: u.id },
    );
    expect(auditoria).toHaveLength(1);
  });

  test('T2-O7 CA-H02: conta bloqueada também cancela; sem login é 401', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.assinarNoCartao(u);
    await executar(m.pool, "UPDATE assinatura SET status = 'SOMENTE_LEITURA' WHERE usuario_id = :u", {
      u: u.id,
    });
    expect((await m.como(u, 'POST', '/eu/assinatura/cancelar')).status).toBe(204);
    for (const rota of ['cancelar', 'desistir']) {
      const r = await m.app.request(`/api/v1/eu/assinatura/${rota}`, { method: 'POST' });
      expect(r.status).toBe(401);
    }
  });

  test('T2-O7 CA-H02: cobrado depois de cancelar aqui: o dinheiro volta e o período não muda', async () => {
    const m = await montar();
    const u = await m.pessoa();
    const { id } = await m.assinarNoCartao(u);
    const antes = await m.conta(u);
    m.mp.situacao('fora');
    await m.como(u, 'POST', '/eu/assinatura/cancelar');
    await m.fila();
    m.mp.situacao('ok');
    m.relogio.avancar(DIA);
    const { fatura, pagamento } = m.mp.cobrarCartao(id);
    await m.avisarEProcessar('subscription_authorized_payment', fatura.id);
    expect(m.mp.reembolsos.map((r) => r.pagamentoId)).toEqual([pagamento.id]);
    expect((await m.conta(u)).PAGO_ATE).toEqual(antes.PAGO_ATE as Date);
    expect(statusLa(m)).toEqual(['cancelled']);
  });

  test('T2-O7 CA-H02: cancelada pela pessoa no site do gateway vale como cancelar aqui', async () => {
    const m = await montar();
    const u = await m.pessoa();
    const { id } = await m.assinarNoCartao(u);
    m.mp.mudarAssinatura(id, { status: 'cancelled' });
    await m.avisarEProcessar('subscription_preapproval', id);
    const conta = await m.conta(u);
    expect(conta.FIM_EM).toEqual(conta.PAGO_ATE as Date);
    expect((await m.assinaturas(u))[0]?.STATUS).toBe('CANCELADA');
  });

  test('T2-O7 CA-H03: desistir em 7 dias devolve tudo, uma vez, e volta ao que era antes', async () => {
    const m = await montar();
    const u = await m.pessoa();
    const antes = await m.conta(u);
    const { pagamento } = await m.assinarNoCartao(u);
    m.relogio.avancar(7 * DIA - 60_000);
    const [r1, r2] = await Promise.all([
      m.como(u, 'POST', '/eu/assinatura/desistir'),
      m.como(u, 'POST', '/eu/assinatura/desistir'),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([204, 422]);
    await m.fila();
    await m.avisarEProcessar('payment', pagamento.id);
    expect(m.mp.reembolsos.map((r) => r.pagamentoId)).toEqual([pagamento.id]);
    expect(m.mp.reembolsos[0]?.chave).toBeString();
    expect(statusLa(m)).toEqual(['cancelled']);
    expect((await m.conta(u)).PLANO).toBe(antes.PLANO);
    expect((await m.cobrancas(u)).map((c) => c.STATUS)).toEqual(['ESTORNADA']);
  });

  test('T2-O7 CA-H03: no 8º dia, sem pagamento ou com pagamento manual, não há desistência', async () => {
    const m = await montar();
    const [tarde, nada, manual] = [await m.pessoa(), await m.pessoa(), await m.pessoa()];
    await m.pagarPix(tarde);
    m.relogio.avancar(7 * DIA + 60_000);
    await m.pagar(manual);
    for (const [u, motivo] of [
      [tarde, 'PRAZO'],
      [nada, 'SEM_PAGAMENTO'],
      [manual, 'PAGAMENTO_MANUAL'],
    ] as const) {
      const r = await m.como(u, 'POST', '/eu/assinatura/desistir');
      expect(r.corpo).toMatchObject({ code: 'DESISTENCIA_FORA_DO_PRAZO', motivo });
    }
    expect(m.mp.reembolsos).toHaveLength(0);
  });

  test('T2-O7 CA-H04: com o gateway fora, vale aqui na hora e a fila conclui depois', async () => {
    const m = await montar();
    const [cancela, desiste, exclui] = [await m.pessoa(), await m.pessoa(), await m.pessoa()];
    for (const u of [cancela, desiste, exclui]) await m.assinarNoCartao(u);
    m.mp.situacao('fora');
    expect((await m.como(cancela, 'POST', '/eu/assinatura/cancelar')).status).toBe(204);
    expect((await m.como(desiste, 'POST', '/eu/assinatura/desistir')).status).toBe(204);
    expect((await m.conta(desiste)).PLANO).toBe('GRATUITO');
    const excluida = await m.excluir(exclui);
    expect(excluida.status).toBeLessThan(300);
    await m.fila();
    expect((await m.tarefas()).filter((t) => t.CONCLUIDA_EM === null)).toHaveLength(4);
    m.mp.situacao('ok');
    m.relogio.avancar(DIA);
    await m.fila();
    expect((await m.tarefas()).every((t) => t.CONCLUIDA_EM !== null)).toBe(true);
    expect(statusLa(m)).toEqual(['cancelled', 'cancelled', 'cancelled']);
    expect(m.mp.reembolsos).toHaveLength(1);
  });

  test('T2-O7 CA-I01: Pix perto do fim, vencido e volta ao Gratuito: cada aviso sai uma vez', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.pagarPix(u);
    const fim = (await m.conta(u)).PAGO_ATE as Date;
    const rodar = async () => {
      await Promise.all([m.modulos.cobranca.avisar(), m.modulos.cobranca.avisar()]);
      await m.modulos.cobranca.avisar();
    };
    await rodar();
    for (const dias of [-6, -5, -4, -1, 0.5, 5, 7.5]) {
      m.relogio.definir(new Date(fim.getTime() + dias * DIA).toISOString());
      await rodar();
    }
    expect(assuntos(m, u)).toEqual([
      'Pagamento confirmado',
      'Seu plano do Extrato vence em 5 dias',
      'Seu plano do Extrato está para vencer',
      'Não recebemos o pagamento do seu plano',
      'Seu plano do Extrato vai voltar ao Gratuito',
      'Sua conta voltou ao plano Gratuito',
    ]);
  });

  test('T2-O7 CA-H02: quem tem o acesso bloqueado não pode cancelar sozinho: o bloqueio encerra o cartão', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.assinarNoCartao(u);
    expect((await m.como(m.admin, 'POST', `/admin/usuarios/${u.id}/bloquear`)).status).toBeLessThan(300);
    await m.fila();
    expect(statusLa(m)).toEqual(['cancelled']);
  });

  test('T2-O7 CA-H01: cancelar, desistir e cupom de uma pessoa não mexem na conta da outra (RN-ISO-01)', async () => {
    const m = await montar();
    const [ana, bia] = [await m.pessoa(), await m.pessoa()];
    await m.assinarNoCartao(bia);
    const [antes, cobrancas] = [await m.conta(bia), await m.cobrancas(bia)];
    // O corpo não escolhe a conta: quem age é sempre a pessoa do token.
    const corpo = { usuarioId: bia.id };
    await m.como(ana, 'POST', '/eu/assinatura/cancelar', corpo);
    await m.como(ana, 'POST', '/eu/assinatura/desistir', corpo);
    await m.como(ana, 'POST', '/eu/cupom', { ...corpo, codigo: 'QUALQUER' });
    await m.fila();
    expect(await m.conta(bia)).toEqual(antes);
    expect(await m.cobrancas(bia)).toEqual(cobrancas);
    expect(statusLa(m)).toEqual(['authorized']);
    expect(m.mp.reembolsos).toHaveLength(0);
  });

  test('T2-O7 CA-I01: duas instâncias da API avisam ao mesmo tempo e cada aviso sai uma vez', async () => {
    const [m, outra] = [await montarVenda(), await montarVenda()];
    parar = () => {
      m.mp.parar();
      outra.mp.parar();
    };
    const u = await m.pessoa();
    await m.pagarPix(u);
    const fim = (await m.conta(u)).PAGO_ATE as Date;
    for (const x of [m, outra]) x.relogio.definir(new Date(fim.getTime() - 5 * DIA).toISOString());
    await Promise.all([m, outra].map((x) => x.modulos.cobranca.avisar()));
    expect([...assuntos(m, u), ...assuntos(outra, u)].filter((a) => a.includes('5 dias'))).toHaveLength(1);
  });

  for (const status of ['SOMENTE_LEITURA', 'CANCELADA']) {
    test(`T2-O7 CA-H02: conta posta em ${status} pelo admin deixa de ser cobrada no cartão`, async () => {
      const m = await montar();
      const u = await m.pessoa();
      await m.assinarNoCartao(u);
      const antes = await m.conta(u);
      const r = await m.como(m.admin, 'PUT', `/admin/usuarios/${u.id}/assinatura`, {
        planoId: m.planos.pessoal,
        status,
        limitesExtra: {},
        cortesiaAte: null,
        motivo: 'uso indevido',
      });
      expect(r.status).toBeLessThan(300);
      await m.fila();
      expect(statusLa(m)).toEqual(['cancelled']);
      expect((await m.conta(u)).PAGO_ATE).toEqual(antes.PAGO_ATE as Date);
    });
  }

  test('T2-O7 CA-I01: fim do teste avisa uma vez; sem e-mail no ar o aviso espera', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await executar(
      m.pool,
      `UPDATE assinatura SET origem = 'TESTE', plano_id = :p, plano_apos_fim_id = :g, gratis_ate = :f, fim_em = :f
        WHERE usuario_id = :u`,
      {
        p: m.planos.pessoal,
        g: m.planos.gratuito,
        f: new Date(m.relogio.agora().getTime() + 2 * DIA),
        u: u.id,
      },
    );
    m.mail.disponivel = false;
    await m.modulos.cobranca.avisar();
    expect(assuntos(m, u)).toEqual([]);
    m.mail.disponivel = true;
    await m.modulos.cobranca.avisar();
    await m.modulos.cobranca.avisar();
    expect(assuntos(m, u)).toEqual(['Seu teste do Extrato termina em breve']);
  });

  test('T2-O7 CA-I02: quem volta pelo cartão depois do vencimento não tem a assinatura nova encerrada', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.pagarPix(u);
    m.relogio.definir(new Date(((await m.conta(u)).FIM_EM as Date).getTime() + 5 * DIA).toISOString());
    expect((await m.contratar(u, 'CARTAO')).status).toBe(200);
    await m.modulos.cobranca.avisar();
    await m.fila();
    expect(statusLa(m)).toEqual(['pending']);
    const id = (await m.assinaturas(u))[0]?.PREAPPROVAL_ID as string;
    m.mp.autorizar(id);
    await m.avisarEProcessar('subscription_preapproval', id);
    await m.modulos.cobranca.avisar();
    await m.fila();
    expect(statusLa(m)).toEqual(['authorized']);
  });

  test('COB CA-03: conta bloqueada não recebe lembrete de prazo; desbloqueada a tempo, recebe um', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.pagarPix(u);
    await m.modulos.cobranca.avisar();
    const situacao = (acao: string) => m.como(m.admin, 'POST', `/admin/usuarios/${u.id}/${acao}`);
    m.relogio.definir(new Date(((await m.conta(u)).PAGO_ATE as Date).getTime() - 0.9 * DIA).toISOString());
    expect((await situacao('bloquear')).status).toBeLessThan(300);
    await m.modulos.cobranca.avisar();
    expect(assuntos(m, u)).toEqual(['Pagamento confirmado']);
    expect((await situacao('desbloquear')).status).toBeLessThan(300);
    await m.modulos.cobranca.avisar();
    await m.modulos.cobranca.avisar();
    expect(assuntos(m, u)).toEqual(['Pagamento confirmado', 'Seu plano do Extrato está para vencer']);
  });

  test('COB CA-04: o recibo já registrado sai mesmo com a conta bloqueada', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.pagarPix(u);
    await m.como(m.admin, 'POST', `/admin/usuarios/${u.id}/bloquear`);
    await m.modulos.cobranca.avisar();
    expect(assuntos(m, u)).toEqual(['Pagamento confirmado']);
  });

  test('COB CA-05: assinatura pausada pelo gateway aparece como pausada e pode ser cancelada', async () => {
    const m = await montar();
    const u = await m.pessoa();
    const { id } = await m.assinarNoCartao(u);
    const plano = async () => (await m.como(u, 'GET', '/eu/plano')).corpo;
    expect(await plano()).toMatchObject({
      renovaSozinho: true,
      podeCancelarRenovacao: true,
      renovacaoPausada: false,
    });
    (m.mp.assinaturas.get(id) as { status: string }).status = 'paused';
    await m.avisarEProcessar('subscription_preapproval', id);
    expect(await plano()).toMatchObject({
      renovaSozinho: false,
      podeCancelarRenovacao: true,
      renovacaoPausada: true,
      renovacao: null,
    });
    expect((await m.como(u, 'POST', '/eu/assinatura/cancelar')).status).toBe(204);
    await m.fila();
    expect(statusLa(m)).toEqual(['cancelled']);
    expect(await plano()).toMatchObject({ podeCancelarRenovacao: false, renovacaoPausada: false });
  });

  test('COB CA-08, CA-09: cartão autorizado no fim da carência espera a primeira cobrança', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.pagarPix(u);
    const fim = (await m.conta(u)).FIM_EM as Date;
    m.relogio.definir(new Date(fim.getTime() - 3_600_000).toISOString());
    await m.contratar(u, 'CARTAO');
    const id = (await m.assinaturas(u)).at(-1)?.PREAPPROVAL_ID as string;
    m.mp.autorizar(id);
    await m.avisarEProcessar('subscription_preapproval', id);
    m.relogio.definir(new Date(fim.getTime() + DIA).toISOString());
    await m.modulos.cobranca.avisar();
    await m.fila();
    expect(statusLa(m)).toEqual(['authorized']);
    const aprovadaEm = m.relogio.agora();
    const { fatura } = m.mp.cobrarCartao(id);
    await m.avisarEProcessar('subscription_authorized_payment', fatura.id);
    expect((await m.cobrancas(u)).at(-1)).toMatchObject({ STATUS: 'PAGA', PERIODO_INICIO: aprovadaEm });
    expect((await m.como(u, 'GET', '/eu/plano')).corpo).toMatchObject({ plano: { codigo: 'PESSOAL' } });
  });

  test('COB CA-08: sem a primeira cobrança em 2 dias, a assinatura é encerrada', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.pagarPix(u);
    const fim = (await m.conta(u)).FIM_EM as Date;
    const pedidaEm = fim.getTime() - 3_600_000;
    m.relogio.definir(new Date(pedidaEm).toISOString());
    await m.contratar(u, 'CARTAO');
    m.relogio.definir(new Date(pedidaEm + 2 * DIA).toISOString());
    await m.modulos.cobranca.avisar();
    await m.fila();
    expect(statusLa(m)).toEqual(['cancelled']);
  });

  test('T2-O7 CA-V03: checkout de cartão abandonado e cancelado lá não tira a carência de quem paga por Pix', async () => {
    const m = await montar();
    const u = await m.pessoa();
    await m.pagarPix(u);
    const pagoAte = (await m.conta(u)).PAGO_ATE as Date;
    const fimEm = (await m.conta(u)).FIM_EM as Date;
    m.relogio.definir(new Date(pagoAte.getTime() - 5 * DIA).toISOString());
    expect((await m.contratar(u, 'CARTAO')).status).toBe(200);
    const id = (await m.assinaturas(u))[0]?.PREAPPROVAL_ID as string;
    const la = m.mp.assinaturas.get(id) as { status: string };
    la.status = 'cancelled';
    await m.avisarEProcessar('subscription_preapproval', id);
    expect((await m.assinaturas(u))[0]?.STATUS).toBe('CANCELADA');
    expect((await m.conta(u)).FIM_EM).toEqual(fimEm);
  });

  test('T2-O7 CA-I02: fim da carência no cartão cancela lá e avisa a volta ao Gratuito', async () => {
    const m = await montar();
    await configurar(m.pool, { dias_carencia: 7 });
    const u = await m.pessoa();
    await m.assinarNoCartao(u);
    const pagoAte = (await m.conta(u)).PAGO_ATE as Date;
    m.relogio.definir(new Date(pagoAte.getTime() + 6 * DIA).toISOString());
    await m.modulos.cobranca.avisar();
    await m.fila();
    expect(statusLa(m)).toEqual(['authorized']);
    m.relogio.avancar(2 * DIA);
    await m.modulos.cobranca.avisar();
    await m.fila();
    expect(statusLa(m)).toEqual(['cancelled']);
    expect(assuntos(m, u)).toContain('Sua conta voltou ao plano Gratuito');
  });
});
