import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { definirModo, definirPlanoPadrao, pedir, restaurarCadastro } from '../../support/cadastro';
import { aguardarAte } from '../../support/esperar';
import { CAPTCHA_OK, cadastroPronto, MailFalso } from '../../support/identity';
import { consultar, executar, obterBancoDeTeste } from '../../support/postgres';
import { criarAppDeTeste, criarUsuarioDeTeste } from '../../support/usuarios';

const novoEmail = () => `novo@${crypto.randomUUID().slice(0, 8)}.com`;
const SENHA = 'uma-senha-bem-grande';

async function montar(opcoes: Parameters<typeof criarAppDeTeste>[0] = {}) {
  const { pool } = await obterBancoDeTeste();
  const mail = new MailFalso();
  const app = await criarAppDeTeste({ mail, cadastro: cadastroPronto(), ...opcoes });
  const solicitar = (email: string, extra: object = {}) =>
    pedir(app, 'POST', '/cadastro/solicitar', {
      corpo: { email, versaoTermos: 'v1', versaoPrivacidade: 'v1', tokenCaptcha: CAPTCHA_OK, ...extra },
    });
  /** Pede o cadastro e devolve o token do link que chegou por e-mail. */
  const pedirLink = async (email: string) => {
    const antes = mail.enviados.length;
    expect((await solicitar(email)).status).toBe(202);
    await aguardarAte(() => mail.enviados.length > antes);
    return mail.enviados.at(-1)?.texto.match(/confirmar-cadastro\/([\w-]{43})/)?.[1] as string;
  };
  const confirmar = (token: string, extra: object = {}) =>
    pedir(app, 'POST', '/cadastro/confirmar', { corpo: { token, nome: 'Bia', senha: SENHA, ...extra } });
  const contas = (email: string) =>
    consultar<{ ID: number; EMAIL_VERIFICADO_EM: Date | null; PLANO: string; PAPEL: string }>(
      pool,
      `SELECT u.id, u.email_verificado_em, u.papel, p.codigo AS plano FROM usuario u
         JOIN assinatura a ON a.usuario_id = u.id JOIN plano p ON p.id = a.plano_id WHERE u.email = :e`,
      { e: email },
    );
  return { pool, app, mail, solicitar, pedirLink, confirmar, contas };
}

describe('A1: cadastro público com confirmação de e-mail (RN-ABE-03, RN-ABE-04)', () => {
  beforeEach(async () => {
    const { pool } = await obterBancoDeTeste();
    await definirPlanoPadrao(pool, 'GRATUITO');
    await definirModo(pool, 'ABERTO');
  });
  afterEach(async () => restaurarCadastro((await obterBancoDeTeste()).pool));

  test('T2-O6 CA-C01: fechado ou em lista de espera, recusa e nada é gravado', async () => {
    const m = await montar();
    for (const modo of ['FECHADO', 'LISTA_DE_ESPERA'] as const) {
      await definirModo(m.pool, modo);
      const email = novoEmail();
      const r = await m.solicitar(email);
      expect([r.status, r.corpo.code]).toEqual([403, 'CADASTRO_FECHADO']);
      expect(
        await consultar(m.pool, 'SELECT id FROM cadastro_pendente WHERE email = :e', { e: email }),
      ).toEqual([]);
    }
    expect(m.mail.enviados).toEqual([]);
  });

  test('T2-O6 CA-T01: sem aceitar os termos ou a privacidade, recusa', async () => {
    const m = await montar();
    for (const falta of [
      { versaoTermos: undefined },
      { versaoPrivacidade: undefined },
      { versaoTermos: 'v0' },
    ]) {
      const r = await m.solicitar(novoEmail(), falta);
      expect([r.status, r.corpo.code]).toEqual([422, 'ACEITE_OBRIGATORIO']);
    }
  });

  test('T2-O6 CA-U01: a resposta é igual para e-mail novo e cadastrado; o cadastrado recebe só o aviso', async () => {
    const m = await montar();
    const u = await criarUsuarioDeTeste(m.pool);
    const novo = await m.solicitar(novoEmail());
    const existente = await m.solicitar(u.email.toUpperCase());
    expect(novo.status).toBe(202);
    expect(existente).toEqual(novo);
    await aguardarAte(() => m.mail.enviados.length === 2);
    const aviso = m.mail.enviados.find((e) => e.para === u.email);
    expect(aviso?.texto).toContain('já tem uma conta');
    expect(aviso?.texto).not.toContain('confirmar-cadastro');
    expect(
      await consultar(m.pool, 'SELECT id FROM cadastro_pendente WHERE email = :e', { e: u.email }),
    ).toEqual([]);
  });

  test('T2-O6 CA-U02: o link cria a conta com o plano padrão, e-mail verificado, aceites e sessão', async () => {
    const m = await montar();
    const email = novoEmail();
    const token = await m.pedirLink(email);
    expect(await m.contas(email)).toEqual([]);
    expect(
      await consultar(m.pool, 'SELECT id FROM cadastro_pendente WHERE token_hash = :t', { t: token }),
    ).toEqual([]);
    expect((await pedir(m.app, 'GET', `/cadastro/confirmar/${token}`)).corpo).toEqual({ email });

    const r = await m.confirmar(token);
    expect(r.status).toBe(201);
    expect(r.corpo.usuario).toMatchObject({ nome: 'Bia', email, papel: 'USER', aceiteNecessario: false });
    const [conta] = await m.contas(email);
    expect(conta).toMatchObject({ PLANO: 'GRATUITO', PAPEL: 'USER', EMAIL_VERIFICADO_EM: expect.any(Date) });
    const eu = await pedir(m.app, 'GET', '/eu', { token: r.corpo.accessToken as string });
    expect(eu.corpo.email).toBe(email);
    expect((await pedir(m.app, 'POST', '/auth/login', { corpo: { email, senha: SENHA } })).status).toBe(200);
  });

  test('T2-O6 CA-U02: nome e senha mandados no pedido são ignorados; só valem os da confirmação', async () => {
    const m = await montar();
    const email = novoEmail();
    await m.solicitar(email, { nome: 'Intruso', senha: 'senha-de-quem-pediu' });
    await aguardarAte(() => m.mail.enviados.length === 1);
    const token = m.mail.enviados[0]?.texto.match(/confirmar-cadastro\/([\w-]{43})/)?.[1] as string;
    const entrada = (senha: string) => pedir(m.app, 'POST', '/auth/login', { corpo: { email, senha } });
    expect((await m.confirmar(token)).corpo.usuario).toMatchObject({ nome: 'Bia' });
    expect((await entrada('senha-de-quem-pediu')).status).toBe(401);
    expect((await entrada(SENHA)).status).toBe(200);
  });

  test('T2-O6 CA-U03: senha curta ou nome vazio na confirmação não gasta o link', async () => {
    const m = await montar();
    const token = await m.pedirLink(novoEmail());
    expect((await m.confirmar(token, { senha: 'curta' })).status).toBe(400);
    expect((await m.confirmar(token, { nome: '  ' })).status).toBe(400);
    expect((await m.confirmar(token)).status).toBe(201);
  });

  test('T2-O6 CA-U02: a confirmação fica na auditoria sem o e-mail', async () => {
    const m = await montar();
    const email = novoEmail();
    await m.confirmar(await m.pedirLink(email));
    const [conta] = await m.contas(email);
    const eventos = await consultar<{ DETALHE: unknown }>(
      m.pool,
      `SELECT detalhe FROM auditoria WHERE acao = 'CADASTRO_CONFIRMADO' AND (alvo_id = :u OR ator_id = :u)`,
      { u: conta?.ID as number },
    );
    expect(eventos).toHaveLength(1);
    expect(JSON.stringify(eventos)).not.toContain(email);
  });

  test('RN-USR-12: excluir a conta apaga também os pedidos de cadastro do e-mail', async () => {
    const m = await montar();
    const email = novoEmail();
    const token = await m.pedirLink(email);
    await m.pedirLink(email);
    const r = await m.confirmar(token);
    const saida = await pedir(m.app, 'POST', '/auth/conta/excluir', {
      corpo: { senha: SENHA },
      token: r.corpo.accessToken as string,
    });
    expect(saida.status).toBe(204);
    expect(
      await consultar(m.pool, 'SELECT id FROM cadastro_pendente WHERE email = :e', { e: email }),
    ).toEqual([]);
  });

  test('T2-O6 CA-U03: link usado, vencido ou adulterado responde 422 e não cria conta', async () => {
    const m = await montar();
    const usado = await m.pedirLink(novoEmail());
    await m.confirmar(usado);
    const emailVencido = novoEmail();
    const vencido = await m.pedirLink(emailVencido);
    await executar(m.pool, 'UPDATE cadastro_pendente SET expira_em = now() WHERE email = :e', {
      e: emailVencido,
    });
    for (const token of [usado, vencido, 'x'.repeat(43), 'curto']) {
      const r = await m.confirmar(token);
      expect([r.status, r.corpo.code]).toEqual([422, 'TOKEN_INVALIDO']);
      expect((await pedir(m.app, 'GET', `/cadastro/confirmar/${token}`)).corpo.code).toBe('TOKEN_INVALIDO');
    }
    expect(await m.contas(emailVencido)).toEqual([]);
  });

  test('T2-O6 CA-U04: confirmações simultâneas do mesmo link criam uma conta só', async () => {
    const m = await montar();
    const email = novoEmail();
    const token = await m.pedirLink(email);
    const rs = await Promise.all([1, 2, 3, 4].map(() => m.confirmar(token)));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 422, 422, 422]);
    expect(await m.contas(email)).toHaveLength(1);
  });

  test('T2-O6 CA-U04: o segundo link do mesmo e-mail não cria outra conta nem troca a senha', async () => {
    const m = await montar();
    const email = novoEmail();
    const [a, b] = [await m.pedirLink(email), await m.pedirLink(email)];
    expect((await m.confirmar(a)).status).toBe(201);
    expect((await m.confirmar(b, { senha: 'outra-senha-bem-grande' })).corpo.code).toBe('TOKEN_INVALIDO');
    expect((await pedir(m.app, 'POST', '/auth/login', { corpo: { email, senha: SENHA } })).status).toBe(200);
  });

  test('T2-O6 CA-L01: duas confirmações simultâneas não passam do teto e o link recusado continua valendo', async () => {
    const m = await montar();
    const links = [await m.pedirLink(novoEmail()), await m.pedirLink(novoEmail())];
    const [c] = await consultar<{ N: number }>(m.pool, 'SELECT count(*)::int AS n FROM usuario');
    const teto = (c?.N ?? 0) + 1;
    await definirModo(m.pool, 'ABERTO', teto);
    const rs = await Promise.all(links.map((l) => m.confirmar(l)));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 403]);
    expect(rs.find((r) => r.status === 403)?.corpo.code).toBe('CADASTRO_FECHADO');
    await definirModo(m.pool, 'ABERTO', teto + 1);
    const recusado = links[rs.findIndex((r) => r.status === 403)] as string;
    expect((await m.confirmar(recusado)).status).toBe(201);
  });

  test('T2-O6 CA-U05: a conta nova não vê dado de ninguém e respeita a cota do plano', async () => {
    const m = await montar();
    const r = await m.confirmar(await m.pedirLink(novoEmail()));
    const token = r.corpo.accessToken as string;
    const outra = await m.confirmar(await m.pedirLink(novoEmail()));
    const dono = outra.corpo.accessToken as string;
    const aporte = await pedir(m.app, 'POST', '/lancamentos', {
      corpo: { tipo: 'APORTE_RESERVA', dataLancamento: '2026-12-10', valor: 12_345 },
      token: dono,
    });
    expect(aporte.status).toBe(201);
    const doMes = (t: string) => pedir(m.app, 'GET', '/lancamentos?competencia=2026-12', { token: t });
    expect((await doMes(dono)).corpo.itens).toHaveLength(1);
    expect((await doMes(token)).corpo.itens).toEqual([]);
    const alheio = `/lancamentos/${(aporte.corpo as { id: string }).id}`;
    expect((await pedir(m.app, 'GET', alheio, { token })).status).toBe(404);
    const plano = await pedir(m.app, 'GET', '/eu/plano', { token });
    expect(plano.corpo).toMatchObject({ plano: { codigo: 'GRATUITO' }, limites: { veiculos: 1 } });
    const veiculo = (nome: string) => pedir(m.app, 'POST', '/veiculos', { corpo: { nome }, token });
    expect((await veiculo('Um')).status).toBe(201);
    expect((await veiculo('Dois')).corpo.code).toBe('COTA_EXCEDIDA');
    expect((await pedir(m.app, 'GET', '/admin/usuarios', { token })).status).toBe(403);
  });

  test('T2-O6 CA-A03: provedor público tem teto próprio, maior que o dos outros domínios', async () => {
    const m = await montar({
      cadastro: {
        ...cadastroPronto(),
        limites: { porEmailDia: 3, porDominioHora: 1, porProvedorHora: 2 },
      },
    });
    const noGmail = () => m.solicitar(`${crypto.randomUUID().slice(0, 12)}@gmail.com`);
    expect([(await noGmail()).status, (await noGmail()).status, (await noGmail()).status]).toEqual([
      202, 202, 429,
    ]);
  });

  test('T2-O6 CA-A03: a 11ª confirmação do mesmo IP em uma hora responde 429', async () => {
    const m = await montar();
    const status: number[] = [];
    for (let i = 0; i < 11; i++) {
      const corpo = { token: 'x'.repeat(43), nome: 'Bia', senha: SENHA };
      status.push((await pedir(m.app, 'POST', '/cadastro/confirmar', { corpo, ip: '203.0.113.61' })).status);
    }
    expect(status.slice(0, 10).every((s) => s === 422)).toBe(true);
    expect(status[10]).toBe(429);
  });

  test('falha de SMTP não muda a resposta', async () => {
    const mail = new MailFalso();
    mail.enviar = () => Promise.reject(new Error('smtp fora'));
    const m = await montar({ mail });
    expect((await m.solicitar(novoEmail())).status).toBe(202);
  });
});
