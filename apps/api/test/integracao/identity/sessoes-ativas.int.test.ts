import { describe, expect, test } from 'bun:test';
import type { SessaoAtivaDto } from '@extrato/shared';
import type { AppHono } from '../../../src/infra/http/app';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { RefreshTokenRepositorioPostgres } from '../../../src/modules/identity/infra/refresh-token-repositorio-postgres';
import { ok } from '../../../src/shared-kernel';
import { corpoDoProblema, usuariosComOnboarding } from '../../support/isolamento';
import { consultar, obterBancoDeTeste } from '../../support/postgres';
import {
  criarAppDeTeste,
  emitirAccessToken,
  errosDoApp,
  marcaDeErros,
  SENHA_PADRAO_TESTE,
} from '../../support/usuarios';

let ipSeq = 0;
const ipNovo = () => `203.0.114.${(ipSeq++ % 250) + 1}`;
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function montar() {
  const { pool } = await obterBancoDeTeste();
  const app = await criarAppDeTeste();
  return { app, pool, ...(await usuariosComOnboarding(app, pool)) };
}

/** Login real com user agent próprio; devolve o cookie `nome=valor`. */
async function entrar(app: AppHono, email: string, userAgent: string): Promise<string> {
  const res = await app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'X-Real-IP': ipNovo(), 'content-type': 'application/json', 'User-Agent': userAgent },
    body: JSON.stringify({ email, senha: SENHA_PADRAO_TESTE }),
  });
  expect(res.status).toBe(200);
  return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
}

async function pedir(
  app: AppHono,
  metodo: string,
  caminho: string,
  token: string,
  cookie?: string,
  userAgent?: string,
): Promise<Response> {
  const antes = marcaDeErros();
  const res = await app.request(`/api/v1${caminho}`, {
    method: metodo,
    headers: {
      'X-Real-IP': '198.51.100.90',
      Authorization: `Bearer ${token}`,
      ...(cookie ? { Cookie: cookie } : {}),
      ...(userAgent ? { 'User-Agent': userAgent } : {}),
    },
  });
  if (res.status === 500) throw new Error(`500 em ${metodo} ${caminho}: ${errosDoApp(antes)}`);
  return res;
}

const listar = async (app: AppHono, token: string, cookie?: string) => {
  const res = await pedir(app, 'GET', '/auth/sessoes', token, cookie);
  expect(res.status).toBe(200);
  return ((await res.json()) as { itens: SessaoAtivaDto[] }).itens;
};

const refresh = (app: AppHono, cookie: string) =>
  app.request('/api/v1/auth/refresh', {
    method: 'POST',
    headers: { 'X-Real-IP': ipNovo(), Cookie: cookie },
  });

const familiaDe = async (pool: Awaited<ReturnType<typeof montar>>['pool'], usuarioId: number) =>
  (
    await consultar<{ FAMILIA_ID: string }>(
      pool,
      'SELECT DISTINCT familia_id FROM refresh_token WHERE usuario_id = :usuarioId ORDER BY familia_id',
      { usuarioId },
    )
  ).map((l) => l.FAMILIA_ID);

describe('sessões ativas (RF-AUT-08)', () => {
  test('RF-AUT-08: lista as sessões vivas, marca a atual e usa o último uso do refresh', async () => {
    const { app, a } = await montar();
    const c1 = await entrar(app, a.usuario.email, 'Navegador-Um/1.0');
    await pausa(1100);
    await entrar(app, a.usuario.email, 'Navegador-Dois/2.0');
    await pausa(1100);
    const r = await refresh(app, c1);
    expect(r.status).toBe(200);
    const c1Novo = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

    const itens = await listar(app, a.token, c1Novo);
    const atual = itens.find((i) => i.atual);
    const outra = itens.find((i) => !i.atual);
    expect(itens.filter((i) => i.atual)).toHaveLength(1);
    expect(atual && outra && itens.length === 2).toBe(true);
    if (!atual || !outra) return;
    // O refresh sem User-Agent herda o do token anterior.
    expect(atual.userAgent).toBe('Navegador-Um/1.0');
    expect(outra.userAgent).toBe('Navegador-Dois/2.0');
    expect(Date.parse(atual.ultimoUsoEm)).toBeGreaterThan(Date.parse(atual.criadaEm));
    expect(Date.parse(atual.criadaEm)).toBeLessThan(Date.parse(outra.criadaEm));
    // Ordem: último uso mais recente primeiro.
    expect(itens[0]?.id).toBe(atual.id);
    expect(JSON.stringify(itens)).not.toContain('198.51.100');
    expect(Object.keys(atual).sort()).toEqual(['atual', 'criadaEm', 'id', 'ultimoUsoEm', 'userAgent']);
  });

  test('RF-AUT-08: sem cookie nenhuma sessão é a atual', async () => {
    const { app, a } = await montar();
    await entrar(app, a.usuario.email, 'X/1');
    const itens = await listar(app, a.token);
    expect(itens.some((i) => i.atual)).toBe(false);
  });

  test('RF-AUT-08: encerra outra sessão (204), o refresh dela falha com 401 e a auditoria registra', async () => {
    const { app, pool, a } = await montar();
    const c1 = await entrar(app, a.usuario.email, 'Um/1');
    const c2 = await entrar(app, a.usuario.email, 'Dois/2');
    const itens = await listar(app, a.token, c1);
    const outra = itens.find((i) => !i.atual);
    expect(outra).toBeDefined();

    const res = await pedir(app, 'DELETE', `/auth/sessoes/${outra?.id}`, a.token, c1);
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect((await refresh(app, c2)).status).toBe(401);
    expect((await listar(app, a.token, c1)).map((i) => i.id)).toEqual([itens.find((i) => i.atual)?.id ?? '']);

    const aud = await consultar<{ Q: number }>(
      pool,
      `SELECT JSON_VALUE(detalhe, '$.quantidade' RETURNING integer) AS q FROM auditoria
       WHERE acao = 'AUTH_SESSAO_ENCERRADA' AND ator_id = :id`,
      { id: a.usuario.id },
    );
    expect(aud.map((l) => l.Q)).toEqual([1]);
    const det = await consultar<{ A: string }>(
      pool,
      `SELECT detalhe->>'atual' AS a FROM auditoria
       WHERE acao = 'AUTH_SESSAO_ENCERRADA' AND ator_id = :id`,
      { id: a.usuario.id },
    );
    expect(det.map((l) => l.A)).toEqual(['false']);
    const propria = (await listar(app, a.token, c1)).find((i) => i.atual);
    await pedir(app, 'DELETE', `/auth/sessoes/${propria?.id}`, a.token, c1);
    const det2 = await consultar<{ A: string }>(
      pool,
      `SELECT detalhe->>'atual' AS a FROM auditoria
       WHERE acao = 'AUTH_SESSAO_ENCERRADA' AND ator_id = :id ORDER BY id`,
      { id: a.usuario.id },
    );
    expect(det2.map((l) => l.A)).toEqual(['false', 'true']);
  });

  test('RF-AUT-08: família com token expirado dá 404 e encerrar-outras sem outras não audita', async () => {
    const { app, pool, a } = await montar();
    const c1 = await entrar(app, a.usuario.email, 'Um/1');
    await entrar(app, a.usuario.email, 'Dois/2');
    const outra = (await listar(app, a.token, c1)).find((i) => !i.atual);
    await consultar(
      pool,
      "UPDATE refresh_token SET expira_em = now() - interval '1 day' WHERE familia_id = :f",
      { f: outra?.id ?? '' },
    );
    const res = await pedir(app, 'DELETE', `/auth/sessoes/${outra?.id}`, a.token, c1);
    expect(res.status).toBe(404);
    const vazio = await pedir(app, 'POST', '/auth/sessoes/encerrar-outras', a.token, c1);
    expect(await vazio.json()).toEqual({ encerradas: 0 });
    const aud = await consultar(
      pool,
      "SELECT id FROM auditoria WHERE acao = 'AUTH_SESSAO_ENCERRADA' AND ator_id = :id",
      {
        id: a.usuario.id,
      },
    );
    expect(aud).toEqual([]);
  });

  test('RNF-09: o user agent gravado perde caracteres de controle e é cortado em 300', async () => {
    const { pool, a } = await montar();
    const r = await new UnitOfWorkPostgres(pool).executar(async (cx) => {
      await new RefreshTokenRepositorioPostgres(cx).criar({
        usuarioId: a.usuario.id,
        familiaId: crypto.randomUUID(),
        tokenHash: crypto.randomUUID().replaceAll('-', '').padEnd(64, '0'),
        expiraEm: new Date(Date.now() + 60_000),
        userAgent: `Bom\u0001/\u007f1\u0085.0${'x'.repeat(400)}`,
        ip: null,
      });
      return ok(undefined);
    });
    expect(r.ok).toBe(true);
    const [l] = await consultar<{ UA: string }>(
      pool,
      'SELECT user_agent AS ua FROM refresh_token WHERE usuario_id = :id',
      { id: a.usuario.id },
    );
    expect(l?.UA.startsWith('Bom/1.0xxx')).toBe(true);
    expect(l?.UA.length).toBe(300);
  });

  test('RF-AUT-08: encerrar a própria sessão pelo DELETE limpa o cookie', async () => {
    const { app, a } = await montar();
    const c1 = await entrar(app, a.usuario.email, 'Um/1');
    const atual = (await listar(app, a.token, c1)).find((i) => i.atual);
    const res = await pedir(app, 'DELETE', `/auth/sessoes/${atual?.id}`, a.token, c1);
    expect(res.status).toBe(204);
    const sc = res.headers.get('set-cookie') ?? '';
    expect(sc).toContain('extrato_refresh=;');
    expect(sc).toContain('Max-Age=0');
    expect((await refresh(app, c1)).status).toBe(401);
  });

  test('RF-AUT-08: encerrar-outras deixa só a atual; sem cookie válido encerra todas', async () => {
    const { app, a } = await montar();
    const c1 = await entrar(app, a.usuario.email, 'Um/1');
    await entrar(app, a.usuario.email, 'Dois/2');
    await entrar(app, a.usuario.email, 'Tres/3');
    const res = await pedir(app, 'POST', '/auth/sessoes/encerrar-outras', a.token, c1);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ encerradas: 2 });
    // M-07: encerrar sessões corta os access tokens já emitidos; o cliente renova e segue com um novo.
    const tokenNovo = await emitirAccessToken(a.usuario);
    const restantes = await listar(app, tokenNovo, c1);
    expect(restantes).toHaveLength(1);
    expect(restantes[0]?.atual).toBe(true);

    const todas = await pedir(app, 'POST', '/auth/sessoes/encerrar-outras', tokenNovo);
    expect(await todas.json()).toEqual({ encerradas: 1 });
    expect(await listar(app, await emitirAccessToken(a.usuario))).toEqual([]);
  });

  test('RN-ISO-03: B e ADMIN C recebem o mesmo 404 de um UUID inexistente; a sessão de A continua viva', async () => {
    const { app, pool, a, b, adminC } = await montar();
    const ca = await entrar(app, a.usuario.email, 'A/1');
    await entrar(app, b.usuario.email, 'B/1');
    const [familiaA] = await familiaDe(pool, a.usuario.id);

    for (const intruso of [b, adminC]) {
      const alheia = await pedir(app, 'DELETE', `/auth/sessoes/${familiaA}`, intruso.token);
      const inexistente = await pedir(app, 'DELETE', `/auth/sessoes/${crypto.randomUUID()}`, intruso.token);
      const malformado = await pedir(app, 'DELETE', '/auth/sessoes/nao-e-uuid', intruso.token);
      expect(alheia.status).toBe(404);
      expect(inexistente.status).toBe(404);
      expect(malformado.status).toBe(404);
      const esperado = await corpoDoProblema(inexistente);
      expect(await corpoDoProblema(alheia)).toEqual(esperado);
      expect(await corpoDoProblema(malformado)).toEqual(esperado);
      expect(esperado.code).toBe('RECURSO_NAO_ENCONTRADO');
    }
    expect((await refresh(app, ca)).status).toBe(200);
    // A lista de B nunca traz famílias de A; encerrar-outras de B não toca A.
    const deB = await listar(app, b.token);
    expect(deB.some((i) => i.id === familiaA)).toBe(false);
    await pedir(app, 'POST', '/auth/sessoes/encerrar-outras', b.token);
    expect((await listar(app, a.token)).length).toBe(1);
  });

  test('RF-AUT-08: cookie de refresh de outro usuário não marca nenhuma sessão como atual', async () => {
    const { app, a, b } = await montar();
    await entrar(app, a.usuario.email, 'A/1');
    const cb = await entrar(app, b.usuario.email, 'B/1');
    const itens = await listar(app, a.token, cb);
    expect(itens.some((i) => i.atual)).toBe(false);
  });

  test('exige autenticação (401)', async () => {
    const { app } = await montar();
    for (const [m, c] of [
      ['GET', '/auth/sessoes'],
      ['POST', '/auth/sessoes/encerrar-outras'],
      ['DELETE', `/auth/sessoes/${crypto.randomUUID()}`],
    ] as const) {
      const res = await app.request(`/api/v1${c}`, { method: m });
      expect(res.status).toBe(401);
    }
  });
});
