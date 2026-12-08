import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import type { RotasV1, VariaveisApp } from '../../../infra/http/app';
import { falha, naoEncontrado } from '../../../shared-kernel';
import { type DepsRotasAuth, rotasAuth } from './rotas-auth';

function montar(sair: { rodar: () => Promise<never> }) {
  const naoUsado = { rodar: async () => falha(naoEncontrado()) };
  const passa = async (_c: unknown, next: () => Promise<void>) => next();
  const v1: RotasV1 = new Hono<{ Variables: VariaveisApp }>();
  rotasAuth(v1, {
    entrar: naoUsado,
    renovar: naoUsado,
    sair,
    solicitarRedefinicao: naoUsado,
    consultarRedefinicao: naoUsado,
    redefinirSenha: naoUsado,
    trocarSenha: naoUsado,
    consultarEu: naoUsado,
    mail: { disponivel: true },
    limiteLogin: passa,
    limiteRefresh: passa,
    limitePublico: passa,
    autenticado: passa,
  } as unknown as DepsRotasAuth);
  return v1;
}

describe('POST /auth/logout', () => {
  test('caso de uso que lança exceção ainda limpa o cookie e responde 204', async () => {
    const v1 = montar({
      rodar: async () => {
        throw new Error('banco fora do ar');
      },
    });
    const res = await v1.request('/auth/logout', {
      method: 'POST',
      headers: { Cookie: `extrato_refresh=${'a'.repeat(43)}` },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  test('caso de uso que devolve falha também dá 204', async () => {
    const v1 = montar({ rodar: async () => falha(naoEncontrado()) as never });
    const res = await v1.request('/auth/logout', { method: 'POST' });
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
  });
});
