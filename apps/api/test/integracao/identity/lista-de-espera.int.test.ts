import { afterEach, describe, expect, test } from 'bun:test';
import { definirModo, pedir, restaurarCadastro } from '../../support/cadastro';
import { aguardarAte } from '../../support/esperar';
import { CAPTCHA_OK, cadastroPronto, MailFalso } from '../../support/identity';
import { consultar, obterBancoDeTeste } from '../../support/postgres';
import { criarAppDeTeste, criarUsuarioDeTeste, emitirAccessToken } from '../../support/usuarios';

const unico = () => crypto.randomUUID().slice(0, 8);

async function montar() {
  const { pool } = await obterBancoDeTeste();
  await definirModo(pool, 'LISTA_DE_ESPERA');
  const mail = new MailFalso();
  const app = await criarAppDeTeste({ mail, cadastro: cadastroPronto() });
  const token = await emitirAccessToken(await criarUsuarioDeTeste(pool, { papel: 'ADMIN' }));
  const entrar = (email: string) =>
    pedir(app, 'POST', '/cadastro/lista-de-espera', {
      corpo: { email, versaoPrivacidade: 'v1', tokenCaptcha: CAPTCHA_OK },
    });
  const linhas = (email: string) =>
    consultar<{ ID: number; EMAIL: string; ACEITE_VERSAO: string; LIBERADO_EM: Date | null }>(
      pool,
      'SELECT id, email, aceite_versao, liberado_em FROM lista_de_espera WHERE email = :e',
      { e: email.toLowerCase() },
    );
  const liberar = (ids: number[]) =>
    pedir(app, 'POST', '/admin/lista-de-espera/liberar', { corpo: { ids: ids.map(String) }, token });
  return { pool, app, mail, token, entrar, linhas, liberar };
}

describe('A3: lista de espera', () => {
  afterEach(async () => restaurarCadastro((await obterBancoDeTeste()).pool));

  test('T2-O6 CA-L03: repetido com outra caixa não duplica e a resposta é igual, até para quem tem conta', async () => {
    const m = await montar();
    const email = `ana@${unico()}.com`;
    const primeira = await m.entrar(email);
    const segunda = await m.entrar(email.toUpperCase());
    const comConta = await m.entrar((await criarUsuarioDeTeste(m.pool)).email);
    expect(primeira.status).toBe(202);
    expect(segunda).toEqual(primeira);
    expect(comConta).toEqual(primeira);
    expect(await m.linhas(email)).toMatchObject([{ ACEITE_VERSAO: 'v1', LIBERADO_EM: null }]);
  });

  test('T2-O6 CA-L02: liberar três cria três convites, envia os e-mails e marca liberado_em', async () => {
    const m = await montar();
    const emails = [1, 2, 3].map((n) => `p${n}@${unico()}.com`);
    for (const e of emails) await m.entrar(e);
    const ids = (await Promise.all(emails.map(m.linhas))).map(([l]) => l?.ID as number);
    const lista = await pedir(m.app, 'GET', '/admin/lista-de-espera', { token: m.token });
    const vistos = (lista.corpo.itens as { email: string }[]).map((i) => i.email);
    expect(vistos).toEqual(expect.arrayContaining(emails));

    const r = await m.liberar(ids);
    expect(r.status).toBe(201);
    const convites = r.corpo.convites as { email: string; link: string }[];
    expect(convites.map((c) => c.email)).toEqual(emails);
    expect(r.corpo.semConvite).toBe(0);
    for (const e of emails) expect((await m.linhas(e))[0]?.LIBERADO_EM).not.toBeNull();
    await aguardarAte(() => m.mail.enviados.length === 3);
    expect(m.mail.enviados.map((x) => x.para)).toEqual(emails);

    // O link liberado é um convite comum: abre a conta.
    const token = convites[0]?.link.split('/').at(-1);
    expect((await pedir(m.app, 'GET', `/convites/${token}`)).corpo.email).toBe(emails[0]);

    // Repetir não cria convite de novo.
    expect((await m.liberar(ids)).corpo).toEqual({ convites: [], semConvite: 0 });
  });

  test('T2-O6 CA-L02: duas liberações simultâneas dos mesmos e-mails criam um convite só, sem e-mail na auditoria', async () => {
    const m = await montar();
    const email = `p@${unico()}.com`;
    await m.entrar(email);
    const [l] = await m.linhas(email);
    const rs = await Promise.all([m.liberar([l?.ID as number]), m.liberar([l?.ID as number])]);
    expect(rs.flatMap((r) => r.corpo.convites as object[])).toHaveLength(1);
    const eventos = await consultar(
      m.pool,
      `SELECT detalhe FROM auditoria WHERE acao = 'LISTA_DE_ESPERA_LIBERADA'`,
    );
    expect(eventos.length).toBeGreaterThan(0);
    expect(JSON.stringify(eventos)).not.toContain('@');
  });

  test('T2-O6 CA-L02: quem já tem conta sai da lista sem convite', async () => {
    const m = await montar();
    const u = await criarUsuarioDeTeste(m.pool);
    await m.entrar(u.email);
    const [l] = await m.linhas(u.email);
    expect((await m.liberar([l?.ID as number])).corpo).toEqual({ convites: [], semConvite: 1 });
    expect((await m.linhas(u.email))[0]?.LIBERADO_EM).not.toBeNull();
  });

  test('RN-USR-12: excluir a conta apaga a linha da lista de espera do e-mail', async () => {
    const m = await montar();
    const u = await criarUsuarioDeTeste(m.pool);
    await m.entrar(u.email);
    const r = await pedir(m.app, 'POST', `/admin/usuarios/${u.id}/excluir`, {
      corpo: { email: u.email },
      token: m.token,
    });
    expect(r.status).toBe(204);
    expect(await m.linhas(u.email)).toEqual([]);
  });
});
