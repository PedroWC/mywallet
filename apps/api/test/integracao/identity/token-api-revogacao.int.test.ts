import { describe, expect, test } from 'bun:test';
import type { TokenApiCriadoDto, TokenApiDto } from '@extrato/shared';
import { MailFalso } from '../../support/identity';
import { pedirComo, usuariosComOnboarding } from '../../support/isolamento';
import { obterBancoDeTeste } from '../../support/postgres';
import { criarAppDeTeste, emitirAccessToken, SENHA_PADRAO_TESTE } from '../../support/usuarios';

async function montar() {
  const { pool } = await obterBancoDeTeste();
  const mail = new MailFalso();
  const app = await criarAppDeTeste({ mail });
  return { app, mail, pool, ...(await usuariosComOnboarding(app, pool)) };
}

async function criarToken(app: Awaited<ReturnType<typeof montar>>['app'], jwt: string) {
  const res = await pedirComo(app, jwt, {
    metodo: 'POST',
    caminho: '/tokens-api',
    corpo: { nome: 'Agente', validadeDias: 30, escopos: ['cadastros:ler'] },
  });
  expect(res.status).toBe(201);
  return (await res.json()) as TokenApiCriadoDto;
}

const lerCadastros = (app: Awaited<ReturnType<typeof montar>>['app'], token: string) =>
  pedirComo(app, token, { metodo: 'GET', caminho: '/agente/cadastros' });

const statusDe = async (app: Awaited<ReturnType<typeof montar>>['app'], jwt: string, id: number) => {
  const r = await pedirComo(app, jwt, { metodo: 'GET', caminho: '/tokens-api' });
  return ((await r.json()) as { itens: TokenApiDto[] }).itens.find((t) => t.id === id)?.status;
};

describe('revogação automática dos tokens de API (ADR-15)', () => {
  test('CA-19: bloquear o usuário revoga os tokens; desbloquear não os reativa', async () => {
    const { app, a, adminC } = await montar();
    const t = await criarToken(app, a.token);
    expect((await lerCadastros(app, t.token)).status).toBe(200);

    const bloqueio = await pedirComo(app, adminC.token, {
      metodo: 'POST',
      caminho: `/admin/usuarios/${a.usuario.id}/bloquear`,
    });
    expect(bloqueio.status).toBe(200);
    expect((await lerCadastros(app, t.token)).status).toBe(401);

    const desbloqueio = await pedirComo(app, adminC.token, {
      metodo: 'POST',
      caminho: `/admin/usuarios/${a.usuario.id}/desbloquear`,
    });
    expect(desbloqueio.status).toBe(200);
    expect((await lerCadastros(app, t.token)).status).toBe(401);
    // M-07: o bloqueio corta o access token anterior; o dono entra de novo com um token novo.
    expect(await statusDe(app, await emitirAccessToken(a.usuario), t.id)).toBe('REVOGADO');
  });

  test('CA-20: redefinir a senha pelo link revoga os tokens de API do usuário e só os dele', async () => {
    const { app, mail, a, b } = await montar();
    const doA = await criarToken(app, a.token);
    const doB = await criarToken(app, b.token);

    const pedido = await app.request('/api/v1/auth/senha/esqueci', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Real-IP': '198.51.100.77' },
      body: JSON.stringify({ email: a.usuario.email }),
    });
    expect(pedido.status).toBe(202);
    const link = mail.enviados.at(-1)?.texto.match(/https?:\/\/\S+/)?.[0] ?? '';
    const token = link.split('/').at(-1);
    const redefinicao = await app.request('/api/v1/auth/senha/redefinir', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Real-IP': '198.51.100.77' },
      body: JSON.stringify({ token, novaSenha: `${SENHA_PADRAO_TESTE}-nova` }),
    });
    expect(redefinicao.status).toBe(204);

    expect((await lerCadastros(app, doA.token)).status).toBe(401);
    expect((await lerCadastros(app, doB.token)).status).toBe(200);
  });

  test('CA-21: trocar a senha estando logado mantém os tokens (decisão registrada na ADR-15)', async () => {
    const { app, a } = await montar();
    const t = await criarToken(app, a.token);
    const troca = await pedirComo(app, a.token, {
      metodo: 'PUT',
      caminho: '/auth/senha',
      corpo: { senhaAtual: a.usuario.senha, novaSenha: `${SENHA_PADRAO_TESTE}-outra` },
    });
    expect(troca.status).toBe(204);
    expect((await lerCadastros(app, t.token)).status).toBe(200);
  });

  test('T2-O1 CA-03: logout (que corta os access tokens, M-07) não derruba o token de API', async () => {
    const { app, a } = await montar();
    const t = await criarToken(app, a.token);
    const login = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Real-IP': '198.51.100.77' },
      body: JSON.stringify({ email: a.usuario.email, senha: a.usuario.senha }),
    });
    const cookie = login.headers.get('set-cookie')?.match(/extrato_refresh=([^;]*)/)?.[1] ?? '';
    expect(cookie).not.toBe('');
    const sair = await app.request('/api/v1/auth/logout', {
      method: 'POST',
      headers: { 'X-Real-IP': '198.51.100.77', Cookie: `extrato_refresh=${cookie}` },
    });
    expect(sair.status).toBe(204);
    expect((await lerCadastros(app, t.token)).status).toBe(200);
  });
});
