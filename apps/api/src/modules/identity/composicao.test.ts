import { describe, expect, test } from 'bun:test';
import { guardaDeTeste } from '../../../test/support/guarda';
import { carregarAmbiente } from '../../config/ambiente';
import { ContadorDeTaxaEmMemoria } from '../../infra/contador-de-taxa-memoria';
import { criarApp } from '../../infra/http/app';
import { criarLogger } from '../../infra/logger';
import { MailSenderNulo } from '../../infra/mail/mail-nulo';
import type { Pool } from '../../infra/postgres/pool';
import { relogioFixo } from '../../shared-kernel';
import { criarModuloIdentity, limiteDeLoginEfetivo, limiteDeRequisicoesEfetivo } from './composicao';
import { EmissorJwt } from './infra/jwt-jose';

const SEGREDO = 'segredo-de-teste-com-mais-de-32-caracteres';
const ambiente = carregarAmbiente({
  DATABASE_URL: 'postgres://u:s@localhost/nao-usado',
  JWT_SECRET: SEGREDO,
  APP_URL: 'http://app.teste',
});

/** Pool falso: só a consulta de acesso do middleware responde (usuário ativo). */
function poolFalso(): Pool {
  return {
    query: async () => ({ rows: [{ status: 'ATIVO', papel: 'USER' }] }),
  } as unknown as Pool;
}

function montar() {
  const relogio = relogioFixo('2026-12-07T12:00:00Z');
  const logger = criarLogger('silent');
  const identity = criarModuloIdentity({
    pool: poolFalso(),
    ambiente,
    relogio,
    mail: new MailSenderNulo(),
    guarda: guardaDeTeste,
    contador: new ContadorDeTaxaEmMemoria(),
    onboarding: { garantir: async () => ({ criado: false }) },
    dadosDoUsuario: [],
    cobranca: {
      iniciarTeste: async () => {},
      assinaturaViva: async () => null,
      encerrarRenovacao: async () => false,
    },
    logger,
  });
  const app = criarApp({
    logger,
    prontidao: async () => true,
    relogio,
    montarRotasV1: (v1) => {
      identity.montarRotas(v1);
      // Dois "módulos" de fora de identity usando o middleware exportado.
      v1.get('/modulo-a/x', identity.autenticado, (c) => c.json({ a: c.get('contexto')?.usuarioId }));
      v1.get('/modulo-b/y', identity.autenticado, (c) => c.json({ b: c.get('contexto')?.usuarioId }));
    },
  });
  const pedir = (metodo: string, caminho: string, ip = '203.0.113.7', token?: string) =>
    app.request(`/api/v1${caminho}`, {
      method: metodo,
      headers: { 'X-Real-IP': ip, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  const token = async (usuarioId: number) =>
    (await new EmissorJwt(SEGREDO, relogio).emitir({ usuarioId, papel: 'USER' })).token;
  return { pedir, token };
}

async function repetir(n: number, fn: () => Response | Promise<Response>): Promise<number[]> {
  const status: number[] = [];
  for (let i = 0; i < n; i++) status.push((await fn()).status);
  return status;
}

describe('composição de identity: limites por IP', () => {
  test('POST /auth/refresh tem limite próprio de 300 por IP (não usa o de 30 público)', async () => {
    const { pedir } = montar();
    const status = await repetir(300, () => pedir('POST', '/auth/refresh'));
    expect(status.every((s) => s === 401)).toBe(true);
    expect((await pedir('POST', '/auth/refresh')).status).toBe(429);
    // O limite público (esqueci/redefinir/convites) continua com a cota inteira.
    expect((await pedir('POST', '/auth/senha/esqueci')).status).toBe(400);
    // Outro IP não é afetado.
    expect((await pedir('POST', '/auth/refresh', '203.0.113.8')).status).toBe(401);
  });

  test('POST /auth/logout fica fora de qualquer limite: sempre 204 e limpa o cookie', async () => {
    const { pedir } = montar();
    const status = await repetir(320, () => pedir('POST', '/auth/logout'));
    expect(status.every((s) => s === 204)).toBe(true);
    const res = await pedir('POST', '/auth/logout');
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
  });
});

describe('composição de identity: middleware `autenticado` exportado', () => {
  test('exige Bearer válido', async () => {
    const { pedir } = montar();
    const res = await pedir('GET', '/modulo-a/x');
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('NAO_AUTENTICADO');
  });

  test('RNF-04: rotas de módulos diferentes somam no mesmo limite de 100/min por usuário', async () => {
    const { pedir, token } = montar();
    const t = await token(7);
    const a = await repetir(60, () => pedir('GET', '/modulo-a/x', undefined, t));
    const b = await repetir(39, () => pedir('GET', '/modulo-b/y', undefined, t));
    // A 100ª é uma rota de identity: o limite também é o mesmo das rotas do módulo.
    const eu = await pedir('GET', '/eu', undefined, t);
    expect([...a, ...b].every((s) => s === 200)).toBe(true);
    expect(eu.status).not.toBe(429);
    const estourou = await pedir('GET', '/modulo-b/y', undefined, t);
    expect(estourou.status).toBe(429);
    expect((await estourou.json()).code).toBe('MUITAS_REQUISICOES');
    // Outro usuário tem a própria cota.
    expect((await pedir('GET', '/modulo-a/x', undefined, await token(8))).status).toBe(200);
  });
});

describe('limiteDeLoginEfetivo (RNF-04: knob só em NODE_ENV=test)', () => {
  test('production ignora LIMITE_LOGIN_TESTE: 10', () => {
    expect(limiteDeLoginEfetivo({ NODE_ENV: 'production', LIMITE_LOGIN_TESTE: 1000 })).toBe(10);
  });

  test('development ignora LIMITE_LOGIN_TESTE: 10', () => {
    expect(limiteDeLoginEfetivo({ NODE_ENV: 'development', LIMITE_LOGIN_TESTE: 1000 })).toBe(10);
  });

  test('test com LIMITE_LOGIN_TESTE usa o valor', () => {
    expect(limiteDeLoginEfetivo({ NODE_ENV: 'test', LIMITE_LOGIN_TESTE: 1000 })).toBe(1000);
  });

  test('test sem LIMITE_LOGIN_TESTE: 10', () => {
    expect(limiteDeLoginEfetivo({ NODE_ENV: 'test', LIMITE_LOGIN_TESTE: undefined })).toBe(10);
  });
});

describe('limiteDeRequisicoesEfetivo (knob só em NODE_ENV=test)', () => {
  test('production ignora LIMITE_REQUISICOES_TESTE: 100', () => {
    expect(limiteDeRequisicoesEfetivo({ NODE_ENV: 'production', LIMITE_REQUISICOES_TESTE: 1000 })).toBe(100);
  });

  test('development ignora LIMITE_REQUISICOES_TESTE: 100', () => {
    expect(limiteDeRequisicoesEfetivo({ NODE_ENV: 'development', LIMITE_REQUISICOES_TESTE: 1000 })).toBe(100);
  });

  test('test com LIMITE_REQUISICOES_TESTE usa o valor', () => {
    expect(limiteDeRequisicoesEfetivo({ NODE_ENV: 'test', LIMITE_REQUISICOES_TESTE: 1000 })).toBe(1000);
  });

  test('test sem LIMITE_REQUISICOES_TESTE: 100', () => {
    expect(limiteDeRequisicoesEfetivo({ NODE_ENV: 'test', LIMITE_REQUISICOES_TESTE: undefined })).toBe(100);
  });
});
