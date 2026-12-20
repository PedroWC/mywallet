import { describe, expect, test } from 'bun:test';
import type { AppComRotas } from '../../../src/infra/http/openapi/gerar';
import { acessoDe } from '../../../src/infra/http/validacao';
import { RECURSOS_FINANCEIROS } from '../../support/isolamento';
import { criarAppDeTeste } from '../../support/usuarios';

/** `/lancamentos/:id` e `/lancamentos/17` viram `GET /lancamentos/{}`. */
const normalizar = (metodo: string, caminho: string) =>
  `${metodo} ${caminho.replace(/^\/api\/v1/, '').replace(/:[A-Za-z]+|\/\d+(?=\/|$)|[0-9a-f-]{36}/g, (m) => (m.startsWith('/') ? '/{}' : '{}'))}`;

/**
 * Rotas com parâmetro de recurso que NÃO passam pelo catálogo `RECURSOS_FINANCEIROS`, cada uma com o teste
 * que prova o 404 igual ao inexistente. Rota nova com `:id` precisa entrar no catálogo ou aqui, com motivo.
 */
const COBERTAS_POR_OUTRO_TESTE: Record<string, string> = {
  'DELETE /auth/sessoes/{}': 'identity/sessoes-ativas.int.test.ts (RN-ISO-03)',
  'POST /tokens-api/{}/revogar': 'identity/token-api.int.test.ts (CA-04)',
  'DELETE /tokens-api/{}': 'identity/token-api.int.test.ts (CA-04)',
};

describe('T2-O1 CA-15 (Q1): varredura de isolamento em todas as rotas com recurso por id (RNF-05)', () => {
  test('toda rota autenticada com parâmetro de recurso tem teste de isolamento ou isenção justificada', async () => {
    const app = await criarAppDeTeste();
    const rotas = (app as unknown as AppComRotas).routes;
    const guardas = rotas
      .filter((r) => r.path.endsWith('/*') && acessoDe(r.handler))
      .map((r) => ({ prefixo: r.path.slice(0, -1), nivel: acessoDe(r.handler) }));

    const exigidas = new Set<string>();
    for (const r of rotas) {
      if (r.method === 'ALL' || r.path.endsWith('/*') || !r.path.includes(':')) continue;
      const nivel = acessoDe(r.handler) ?? guardas.find((g) => r.path.startsWith(g.prefixo))?.nivel;
      // Admin só age sobre contas, nunca sobre dado financeiro (D-04): coberto por admin*.int.test.ts.
      if (nivel === 'usuario' || nivel === 'token') exigidas.add(normalizar(r.method, r.path));
    }
    expect(exigidas.size).toBeGreaterThan(20);

    const cobertas = new Set<string>(Object.keys(COBERTAS_POR_OUTRO_TESTE));
    for (const recurso of RECURSOS_FINANCEIROS) {
      const ref = { meio: 1, titular: 1, categoria: 1 };
      for (const r of [recurso.ler(1), ...recurso.rotas(1, ref)])
        cobertas.add(normalizar(r.metodo, r.caminho));
    }

    const semTeste = [...exigidas].filter((r) => !cobertas.has(r)).sort();
    expect(semTeste, 'rotas com id sem teste de isolamento: inclua em RECURSOS_FINANCEIROS').toEqual([]);
  });
});
