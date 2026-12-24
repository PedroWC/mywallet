import { afterEach, describe, expect, test } from 'bun:test';
import { definirModo, definirPlanoPadrao, pedir, restaurarCadastro } from '../../support/cadastro';
import { cadastroPronto, MailFalso } from '../../support/identity';
import { consultar, obterBancoDeTeste } from '../../support/postgres';
import { criarAppDeTeste, criarUsuarioDeTeste, emitirAccessToken } from '../../support/usuarios';

async function montar(opcoes: Parameters<typeof criarAppDeTeste>[0] = { cadastro: cadastroPronto() }) {
  const { pool } = await obterBancoDeTeste();
  const app = await criarAppDeTeste(opcoes);
  const token = await emitirAccessToken(await criarUsuarioDeTeste(pool, { papel: 'ADMIN' }));
  const configurar = (modo: string, limiteUsuarios: number | null = null, t = token) =>
    pedir(app, 'PUT', '/admin/cadastro', { corpo: { modo, limiteUsuarios }, token: t });
  const estado = async () => (await pedir(app, 'GET', '/cadastro/estado')).corpo.modo;
  return { app, pool, token, configurar, estado };
}

describe('A2: modo do cadastro (RN-ABE-01, RN-ABE-05, RN-ABE-06)', () => {
  afterEach(async () => restaurarCadastro((await obterBancoDeTeste()).pool));

  test('T2-O6 CA-C01: nasce fechado; nenhum pedido público é aceito nem gravado', async () => {
    const m = await montar();
    expect(await m.estado()).toBe('FECHADO');
    const corpo = { email: 'fechado@exemplo.com', versaoPrivacidade: 'v1', tokenCaptcha: 'captcha-ok' };
    const r = await pedir(m.app, 'POST', '/cadastro/lista-de-espera', { corpo });
    expect([r.status, r.corpo.code]).toEqual([403, 'CADASTRO_FECHADO']);
    expect(await consultar(m.pool, "SELECT id FROM lista_de_espera WHERE email LIKE 'fechado@%'")).toEqual(
      [],
    );
  });

  test('T2-O6 CA-C02: a mudança vale na requisição seguinte e fica na auditoria', async () => {
    const m = await montar();
    await definirPlanoPadrao(m.pool, 'GRATUITO');
    const r = await m.configurar('ABERTO', 100_000);
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ modo: 'ABERTO', modoEfetivo: 'ABERTO', limiteUsuarios: 100_000 });
    expect(await m.estado()).toBe('ABERTO');
    const [evento] = await consultar<{ DETALHE: string }>(
      m.pool,
      "SELECT detalhe FROM auditoria WHERE acao = 'CADASTRO_CONFIGURADO' ORDER BY id DESC LIMIT 1",
    );
    expect(JSON.parse(evento?.DETALHE ?? 'null')).toEqual({
      antes: { modo: 'FECHADO', limiteUsuarios: null },
      depois: { modo: 'ABERTO', limiteUsuarios: 100_000 },
      papelDoAtor: 'ADMIN',
    });
    expect((await m.configurar('FECHADO')).status).toBe(200);
    expect(await m.estado()).toBe('FECHADO');
  });

  test('T2-O6 CA-C03: sem as pré-condições recusa e diz o que falta', async () => {
    const mail = new MailFalso();
    mail.disponivel = false;
    const nada = await montar({ mail });
    const r = await nada.configurar('ABERTO');
    expect([r.status, r.corpo.code]).toEqual([422, 'ABERTURA_BLOQUEADA']);
    expect(r.corpo.faltas).toEqual(['HCAPTCHA', 'TERMOS', 'SMTP', 'PLANO_PADRAO']);
    expect((await nada.configurar('LISTA_DE_ESPERA')).corpo.faltas).toEqual(['HCAPTCHA', 'TERMOS']);
    expect(await nada.estado()).toBe('FECHADO');

    const pronto = await montar();
    expect((await pronto.configurar('ABERTO')).corpo.faltas).toEqual(['PLANO_PADRAO']);
    expect((await pronto.configurar('LISTA_DE_ESPERA')).status).toBe(200);
  });

  test('T2-O6 CA-C03: aberto, a troca do plano padrão para um sem limites rebaixa o modo efetivo', async () => {
    const m = await montar();
    await definirPlanoPadrao(m.pool, 'GRATUITO');
    await definirModo(m.pool, 'ABERTO');
    expect(await m.estado()).toBe('ABERTO');
    await definirPlanoPadrao(m.pool, 'FUNDADOR');
    expect(await m.estado()).toBe('LISTA_DE_ESPERA');
  });

  test('T2-O6 CA-C04: USER recebe 403 e sem credencial 401; nada muda', async () => {
    const m = await montar();
    const user = await emitirAccessToken(await criarUsuarioDeTeste(m.pool));
    expect((await m.configurar('LISTA_DE_ESPERA', 5, user)).status).toBe(403);
    expect((await pedir(m.app, 'GET', '/admin/cadastro', { token: user })).status).toBe(403);
    expect((await pedir(m.app, 'GET', '/admin/cadastro')).status).toBe(401);
    expect(await m.estado()).toBe('FECHADO');
  });

  test('T2-O6 CA-L01: teto atingido vira lista de espera; subir o teto devolve o modo aberto', async () => {
    const m = await montar();
    await definirPlanoPadrao(m.pool, 'GRATUITO');
    const contas = Number((await pedir(m.app, 'GET', '/admin/cadastro', { token: m.token })).corpo.contas);
    const cheio = await m.configurar('ABERTO', contas);
    expect(cheio.corpo).toMatchObject({ modo: 'ABERTO', modoEfetivo: 'LISTA_DE_ESPERA', contas });
    expect(await m.estado()).toBe('LISTA_DE_ESPERA');
    await m.configurar('ABERTO', contas + 1);
    expect(await m.estado()).toBe('ABERTO');
  });

  test('o estado público não traz contagens nem teto', async () => {
    const m = await montar();
    expect((await pedir(m.app, 'GET', '/cadastro/estado')).corpo).toEqual({
      modo: 'FECHADO',
      chaveCaptcha: 'chave-publica',
      versoes: { termos: 'v1', privacidade: 'v1' },
    });
  });
});
