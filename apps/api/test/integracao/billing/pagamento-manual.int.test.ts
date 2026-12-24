import { afterEach, describe, expect, test } from 'bun:test';
import { montarCobranca, restaurarCobranca } from '../../support/billing';
import { definirPlanoPadrao } from '../../support/cadastro';
import { consultar, executar, obterBancoDeTeste } from '../../support/postgres';

describe('T2-O7 pagamento manual (C3)', () => {
  afterEach(async () => restaurarCobranca((await obterBancoDeTeste()).pool));

  test('T2-O7 CA-C01: o admin registra; a vigência é estendida, com autoria e auditoria', async () => {
    const m = await montarCobranca();
    const u = await m.pessoa();
    const r = await m.pagar(u, { observacao: 'Pix de março' });
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({
      meio: 'MANUAL',
      status: 'PAGA',
      valorCentavos: 1990,
      periodoInicio: '2026-03-10T15:00:00.000Z',
      periodoFim: '2026-04-10T15:00:00.000Z',
    });
    expect(await m.conta(u)).toMatchObject({ PLANO: 'PESSOAL', ORIGEM: 'PAGA' });
    const [c] = await consultar<{ REGISTRADO_POR: number }>(
      m.pool,
      'SELECT registrado_por FROM cobranca WHERE usuario_id = :u',
      { u: u.id },
    );
    expect(c?.REGISTRADO_POR).toBe(m.admin.id);
    const auditoria = await consultar(
      m.pool,
      "SELECT id FROM auditoria WHERE acao = 'PAGAMENTO_REGISTRADO' AND ator_id = :a AND alvo_id = :u",
      { a: m.admin.id, u: u.id },
    );
    expect(auditoria).toHaveLength(1);
  });

  test('T2-O7 CA-C01: usuário comum recebe 403 e nada muda', async () => {
    const m = await montarCobranca();
    const u = await m.pessoa();
    const r = await m.como(u, 'POST', `/admin/usuarios/${u.id}/pagamentos`, {
      planoId: m.planos.pessoal,
      valorCentavos: 1,
      recebidoEm: '2026-03-10T00:00:00Z',
    });
    expect(r.status).toBe(403);
    expect(await m.conta(u)).toMatchObject({ PLANO: 'GRATUITO', ORIGEM: 'PADRAO' });
  });

  test('T2-O7 CA-C02: duas requisições simultâneas com a mesma chave registram um pagamento e um mês', async () => {
    const m = await montarCobranca();
    const u = await m.pessoa();
    const chave = crypto.randomUUID();
    const rs = await Promise.all([m.pagar(u, {}, chave), m.pagar(u, {}, chave), m.pagar(u, {}, chave)]);
    expect(rs.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(new Set(rs.map((r) => r.corpo.id)).size).toBe(1);
    expect((await m.conta(u)).PAGO_ATE).toEqual(new Date('2026-04-10T15:00:00Z'));
    // Chaves diferentes ao mesmo tempo são dois pagamentos: dois meses.
    await Promise.all([m.pagar(u), m.pagar(u)]);
    expect((await m.conta(u)).PAGO_ATE).toEqual(new Date('2026-06-10T15:00:00Z'));
  });

  test('T2-O7 CA-C02: a mesma chave com outros dados responde conflito; sem chave válida, 400', async () => {
    const m = await montarCobranca();
    const u = await m.pessoa();
    const chave = crypto.randomUUID();
    await m.pagar(u, {}, chave);
    const outra = await m.pagar(u, { valorCentavos: 500 }, chave);
    expect([outra.status, outra.corpo.code]).toEqual([409, 'IDEMPOTENCIA_CONFLITO']);
    const ruim = await m.pagar(u, {}, 'nao-e-uuid');
    expect([ruim.status, ruim.corpo.code]).toEqual([400, 'IDEMPOTENCIA_CHAVE_INVALIDA']);
  });

  test('T2-O7 CA-C03: com o plano padrão sem limites, recusa', async () => {
    const m = await montarCobranca();
    const u = await m.pessoa();
    await definirPlanoPadrao(m.pool, 'FUNDADOR');
    const r = await m.pagar(u);
    expect([r.status, r.corpo.code]).toEqual([422, 'VENDA_INDISPONIVEL']);
    expect(r.corpo.faltas).toEqual(['PLANO_PADRAO']);
  });

  test('T2-O7 CA-C01: recusa conta sem limite, plano padrão, data futura e conta inexistente', async () => {
    const m = await montarCobranca();
    const u = await m.pessoa();
    const padrao = await m.pagar(u, { planoId: m.planos.gratuito });
    expect(padrao.corpo).toMatchObject({ code: 'CONTRATACAO_RECUSADA', motivo: 'PLANO_NAO_PAGO' });
    expect((await m.pagar(u, { planoId: 999_999 })).status).toBe(404);
    expect((await m.pagar(u, { recebidoEm: '2026-03-12T00:00:00Z' })).status).toBe(400);
    expect((await m.pagar({ ...u, id: 999_999_999 })).status).toBe(404);
    await executar(
      m.pool,
      "UPDATE assinatura SET plano_id = (SELECT id FROM plano WHERE codigo = 'FUNDADOR') WHERE usuario_id = :u",
      { u: u.id },
    );
    expect((await m.pagar(u)).corpo).toMatchObject({ motivo: 'PLANO_SEM_LIMITE' });
  });
});
