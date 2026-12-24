import { afterEach, describe, expect, test } from 'bun:test';
import { configurar, montarCobranca, restaurarCobranca } from '../../support/billing';
import { definirModo, pedir } from '../../support/cadastro';
import { aguardarAte } from '../../support/esperar';
import { CAPTCHA_OK } from '../../support/identity';
import { consultar, executar, obterBancoDeTeste } from '../../support/postgres';
import type { UsuarioDeTeste } from '../../support/usuarios';

type Montagem = Awaited<ReturnType<typeof montarCobranca>>;
const SENHA = 'uma-senha-bem-grande';

async function porConvite(m: Montagem): Promise<UsuarioDeTeste> {
  const email = `c-${crypto.randomUUID().slice(0, 8)}@teste.dev`;
  const convite = await m.como(m.admin, 'POST', '/admin/convites', { email });
  const token = (convite.corpo.link as string).split('/').at(-1) as string;
  const r = await pedir(m.app, 'POST', `/convites/${token}/aceitar`, {
    corpo: { nome: 'Bia', senha: SENHA },
  });
  expect(r.status).toBe(201);
  return contaDe(m, email);
}

async function porCadastro(m: Montagem): Promise<UsuarioDeTeste> {
  await definirModo(m.pool, 'ABERTO');
  const email = `novo@${crypto.randomUUID().slice(0, 8)}.com`;
  await pedir(m.app, 'POST', '/cadastro/solicitar', {
    corpo: { email, versaoTermos: 'v1', versaoPrivacidade: 'v1', tokenCaptcha: CAPTCHA_OK },
  });
  await aguardarAte(() => m.mail.enviados.some((e) => e.para === email));
  const texto = m.mail.enviados.find((e) => e.para === email)?.texto ?? '';
  const token = texto.match(/confirmar-cadastro\/([\w-]{43})/)?.[1];
  const r = await pedir(m.app, 'POST', '/cadastro/confirmar', {
    corpo: { token, nome: 'Bia', senha: SENHA },
  });
  expect(r.status).toBe(201);
  return contaDe(m, email);
}

async function contaDe(m: Montagem, email: string): Promise<UsuarioDeTeste> {
  const [l] = await consultar<{ ID: number }>(m.pool, 'SELECT id FROM usuario WHERE email = :e', {
    e: email,
  });
  return { id: (l as { ID: number }).ID, email, nome: 'Bia', senha: SENHA, papel: 'USER' };
}

const criarCupom = async (m: Montagem, extra: object = {}) => {
  const codigo = `C-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const r = await m.como(m.admin, 'POST', '/admin/cupons', { codigo, dias: 30, ...extra });
  expect(r.status).toBe(201);
  return { codigo, id: r.corpo.id as string };
};

describe('T2-O7 teste e cupom (B6, RN-TES-01, RN-TES-02)', () => {
  afterEach(async () => restaurarCobranca((await obterBancoDeTeste()).pool));

  for (const [nome, criar] of [
    ['convite', porConvite],
    ['cadastro público', porCadastro],
  ] as const) {
    test(`T2-O7 CA-T01: conta nova por ${nome} ganha 14 dias do plano pago e volta ao Gratuito`, async () => {
      const m = await montarCobranca();
      await configurar(m.pool, { plano_teste_id: m.planos.pessoal });
      const u = await criar(m);
      expect((await m.como(u, 'GET', '/eu/plano')).corpo).toMatchObject({
        plano: { codigo: 'PESSOAL' },
        origem: 'TESTE',
        testeAte: '2026-03-24T15:00:00.000Z',
        cortesiaAte: null,
      });
      m.relogio.definir('2026-03-24T15:00:00Z');
      expect((await m.como(u, 'GET', '/eu/plano')).corpo).toMatchObject({
        plano: { codigo: 'GRATUITO' },
        origem: 'PADRAO',
      });
    });
  }

  test('T2-O7 CA-T01: sem plano de teste, ou com o padrão sem limites, a conta nasce no plano padrão', async () => {
    const m = await montarCobranca();
    expect(await m.conta(await porConvite(m))).toMatchObject({ PLANO: 'GRATUITO', ORIGEM: 'PADRAO' });
    await configurar(m.pool, { plano_teste_id: m.planos.pessoal });
    await executar(m.pool, 'UPDATE plano SET padrao = false WHERE padrao', {});
    await executar(m.pool, "UPDATE plano SET padrao = true WHERE codigo = 'FUNDADOR'", {});
    expect(await m.conta(await porConvite(m))).toMatchObject({ PLANO: 'FUNDADOR', ORIGEM: 'PADRAO' });
  });

  test('T2-O7 CA-T02: quem já usou o teste não ganha outro ao mudar de plano nem ao voltar ao Gratuito', async () => {
    const m = await montarCobranca();
    await configurar(m.pool, { plano_teste_id: m.planos.pessoal });
    const u = await porConvite(m);
    for (const planoId of [m.planos.gratuito, m.planos.pessoal, m.planos.gratuito]) {
      const r = await m.como(m.admin, 'PUT', `/admin/usuarios/${u.id}/assinatura`, {
        planoId,
        status: 'ATIVA',
        limitesExtra: {},
        motivo: 'troca',
      });
      expect(r.status).toBe(204);
    }
    expect(await m.conta(u)).toMatchObject({ PLANO: 'GRATUITO', ORIGEM: 'PADRAO', FIM_EM: null });
  });

  test('T2-O7 CA-T03: cupom de 1 uso, aplicado por duas contas ao mesmo tempo, vale para uma só', async () => {
    const m = await montarCobranca();
    await configurar(m.pool, { plano_teste_id: m.planos.pessoal });
    const { codigo } = await criarCupom(m, { maxUsos: 1 });
    const [a, b] = [await m.pessoa(), await m.pessoa()];
    const rs = await Promise.all([a, b].map((u) => m.como(u, 'POST', '/eu/cupom', { codigo })));
    expect(rs.map((r) => r.status).sort()).toEqual([204, 422]);
    expect(rs.find((r) => r.status === 422)?.corpo.code).toBe('CUPOM_INVALIDO');
    const planos = [await m.conta(a), await m.conta(b)].map((c) => c.PLANO).sort();
    expect(planos).toEqual(['GRATUITO', 'PESSOAL']);
  });

  test('T2-O7 CA-T03: durante o teste, o cupom soma os dias no fim', async () => {
    const m = await montarCobranca();
    await configurar(m.pool, { plano_teste_id: m.planos.pessoal });
    const u = await porConvite(m);
    const { codigo } = await criarCupom(m);
    expect((await m.como(u, 'POST', '/eu/cupom', { codigo: codigo.toLowerCase() })).status).toBe(204);
    expect((await m.conta(u)).FIM_EM).toEqual(new Date('2026-04-23T15:00:00Z'));
  });

  test('T2-O7 CA-T03: cupom não apaga cortesia de outro plano nem plano dado sem prazo, e não é gasto', async () => {
    const m = await montarCobranca();
    await configurar(m.pool, { plano_teste_id: m.planos.pessoal });
    const { codigo, id } = await criarCupom(m);
    const [outroPlano, semPrazo] = [await m.pessoa(), await m.pessoa()];
    await m.pool.query(
      `UPDATE assinatura SET plano_id = (SELECT id FROM plano WHERE codigo = 'FUNDADOR'), origem = 'CORTESIA',
              plano_apos_fim_id = $2, gratis_ate = $3, fim_em = $3 WHERE usuario_id = $1`,
      [outroPlano.id, m.planos.gratuito, new Date('2026-06-24T15:00:00Z')],
    );
    await m.pool.query("UPDATE plano SET limites = '{\"veiculos\":9}' WHERE codigo = 'FUNDADOR'");
    await m.pool.query('UPDATE assinatura SET plano_id = $2 WHERE usuario_id = $1', [
      semPrazo.id,
      m.planos.pessoal,
    ]);
    try {
      for (const u of [outroPlano, semPrazo]) {
        const antes = await m.conta(u);
        expect((await m.como(u, 'POST', '/eu/cupom', { codigo })).corpo.code).toBe('CUPOM_INVALIDO');
        expect(await m.conta(u)).toEqual(antes);
      }
    } finally {
      await m.pool.query("UPDATE plano SET limites = '{}' WHERE codigo = 'FUNDADOR'");
    }
    const { rows } = await m.pool.query('SELECT usos FROM cupom WHERE id = $1', [id]);
    expect(rows[0].usos).toBe(0);
  });

  test('T2-O7 CA-T03: vencido, desativado, inexistente, repetido ou de quem já pagou é inválido', async () => {
    const m = await montarCobranca();
    await configurar(m.pool, { plano_teste_id: m.planos.pessoal });
    const u = await m.pessoa();
    const recusado = async (quem: UsuarioDeTeste, codigo: string) => {
      const r = await m.como(quem, 'POST', '/eu/cupom', { codigo });
      expect([r.status, r.corpo.code]).toEqual([422, 'CUPOM_INVALIDO']);
    };
    await recusado(u, (await criarCupom(m, { validoAte: '2026-03-09T00:00:00Z' })).codigo);
    const desativado = await criarCupom(m);
    await m.como(m.admin, 'PATCH', `/admin/cupons/${desativado.id}`, { ativo: false });
    await recusado(u, desativado.codigo);
    await recusado(u, 'NAO-EXISTE');
    const bom = await criarCupom(m);
    expect((await m.como(u, 'POST', '/eu/cupom', { codigo: bom.codigo })).status).toBe(204);
    await recusado(u, bom.codigo);
    await recusado(u, (await criarCupom(m)).codigo);
    const pagante = await m.pessoa();
    await m.pagar(pagante);
    await recusado(pagante, bom.codigo);
  });

  test('T2-O7 CA-T03: código repetido responde 409 e a lista mostra os usos', async () => {
    const m = await montarCobranca();
    const { codigo, id } = await criarCupom(m);
    const outro = await m.como(m.admin, 'POST', '/admin/cupons', { codigo, dias: 5 });
    expect([outro.status, outro.corpo.code]).toEqual([409, 'CUPOM_JA_EXISTE']);
    const lista = (await m.como(m.admin, 'GET', '/admin/cupons')).corpo.itens as { id: string }[];
    expect(lista.find((c) => c.id === id)).toMatchObject({ codigo, dias: 30, usos: 0, ativo: true });
  });
});
