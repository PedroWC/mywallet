import { describe, expect, test } from 'bun:test';
import {
  esperarNaoEncontradoIndistinguivel,
  pedirComo,
  RECURSOS_FINANCEIROS,
  type RequisicaoDeTeste,
  usuariosComOnboarding,
} from '../../support/isolamento';
import { obterOracleDeTeste } from '../../support/oracle';
import { criarAppDeTeste } from '../../support/usuarios';

type Item = { id: number; nome?: string; estabelecimento?: string };
const json = async <T>(r: Response) => (await r.json()) as T;
const semRequestId = (o: unknown) => {
  const { request_id: _ignorado, ...resto } = o as Record<string, unknown>;
  return resto;
};

async function montar() {
  const { pool } = await obterOracleDeTeste();
  const app = await criarAppDeTeste();
  const u = await usuariosComOnboarding(pool);
  return { app, ...u };
}

describe('isolamento financeiro entre usuários (RNF-05, RN-ISO-01..03, RN-USR-08)', () => {
  for (const recurso of RECURSOS_FINANCEIROS) {
    test(`${recurso.nome}: B e ADMIN C recebem 404 indistinguível e nada muda em A`, async () => {
      const { app, a, b, adminC } = await montar();
      const id = await recurso.criar(app, a.token);
      const antes = await json(await pedirComo(app, a.token, recurso.ler(id)));
      await esperarNaoEncontradoIndistinguivel(app, b.token, recurso.rotas, id);
      await esperarNaoEncontradoIndistinguivel(app, adminC.token, recurso.rotas, id);
      expect(await json(await pedirComo(app, a.token, recurso.ler(id)))).toEqual(antes);
    });
  }

  test('listas de B não contêm ids de A; sugestões e padrões são de B', async () => {
    const { app, a, b } = await montar();
    const ids: Record<string, number> = {};
    for (const r of RECURSOS_FINANCEIROS) ids[r.nome] = await r.criar(app, a.token);
    for (const caminho of [
      '/meios-pagamento?incluirInativos=true',
      '/responsaveis?incluirInativos=true',
      '/categorias?incluirInativos=true',
      '/lancamentos',
    ]) {
      const { itens } = await json<{ itens: Item[] }>(
        await pedirComo(app, b.token, { metodo: 'GET', caminho }),
      );
      const deA = Object.values(ids);
      const nomesA = RECURSOS_FINANCEIROS.map((r) => r.nome);
      expect(nomesA.length).toBeGreaterThan(0);
      if (caminho === '/lancamentos') expect(itens.map((i) => i.id)).not.toContain(ids.lançamento);
      else {
        const doRecurso = {
          '/meios-pagamento': 'meio de pagamento',
          '/responsaveis': 'responsável',
          '/categorias': 'categoria',
        }[caminho.split('?')[0] as string] as string;
        expect(itens.map((i) => i.id)).not.toContain(ids[doRecurso] as number);
      }
      expect(deA.length).toBe(RECURSOS_FINANCEIROS.length);
    }
    const sug = await json<{ itens: unknown[] }>(
      await pedirComo(app, b.token, { metodo: 'GET', caminho: '/lancamentos/sugestoes?prefixo=isol' }),
    );
    expect(sug.itens).toEqual([]);
    const padroes = await json<{ responsavelId: number }>(
      await pedirComo(app, b.token, { metodo: 'GET', caminho: '/lancamentos/padroes' }),
    );
    expect(padroes.responsavelId).toBe(b.titular);
  });

  test('RN-ISO-02: B não referencia meio, responsável ou categoria de A', async () => {
    const { app, a, b } = await montar();
    const ids: Record<string, number> = {};
    for (const r of RECURSOS_FINANCEIROS) ids[r.nome] = await r.criar(app, a.token);
    const base = { valor: 100, estabelecimento: 'X', meioPagamentoId: b.meio, responsavelId: b.titular };
    const inexistente = 999_999_999;
    const tentar = async (campo: string, idAlheio: number, metodo: 'POST' | 'PUT', caminho: string) => {
      const req = (v: number): RequisicaoDeTeste => ({
        metodo,
        caminho,
        corpo: { ...base, data: '2026-12-01', [campo]: v },
      });
      const alheio = await pedirComo(app, b.token, req(idAlheio));
      const nada = await pedirComo(app, b.token, req(inexistente));
      expect(alheio.status).toBe(404);
      const c = await json<Record<string, unknown>>(alheio);
      expect(c.code).toBe('RECURSO_NAO_ENCONTRADO');
      expect(semRequestId(c)).toEqual(semRequestId(await json(nada)));
    };
    const proprio = await json<{ id: number }>(
      await pedirComo(app, b.token, { metodo: 'POST', caminho: '/lancamentos', corpo: base }),
    );
    for (const [campo, nome] of [
      ['meioPagamentoId', 'meio de pagamento'],
      ['responsavelId', 'responsável'],
      ['categoriaId', 'categoria'],
    ] as const) {
      await tentar(campo, ids[nome] as number, 'POST', '/lancamentos');
    }
    await tentar('categoriaId', ids.categoria as number, 'PUT', `/lancamentos/${proprio.id}`);
    const { itens } = await json<{ itens: Item[] }>(
      await pedirComo(app, b.token, { metodo: 'GET', caminho: '/lancamentos' }),
    );
    expect(itens).toHaveLength(1);
    expect((itens[0] as unknown as { categoria: unknown }).categoria).toBeNull();
  });

  test('Idempotency-Key igual em A e B gera dois lançamentos, sem 409', async () => {
    const { app, a, b } = await montar();
    const chave = { 'Idempotency-Key': `chave-${crypto.randomUUID()}` };
    const lanc = (u: { meio: number; titular: number }) => ({
      metodo: 'POST' as const,
      caminho: '/lancamentos',
      corpo: { valor: 500, estabelecimento: 'Comper', meioPagamentoId: u.meio, responsavelId: u.titular },
    });
    const ra = await pedirComo(app, a.token, lanc(a), chave);
    const rb = await pedirComo(app, b.token, lanc(b), chave);
    expect(ra.status).toBe(201);
    expect(rb.status).toBe(201);
    expect((await json<{ id: number }>(ra)).id).not.toBe((await json<{ id: number }>(rb)).id);
  });

  test('PUT /preferencias de B não altera as de A', async () => {
    const { app, a, b } = await montar();
    const ler = { metodo: 'GET' as const, caminho: '/preferencias' };
    const antes = await json(await pedirComo(app, a.token, ler));
    const atual = await json<Record<string, unknown>>(await pedirComo(app, b.token, ler));
    const r = await pedirComo(app, b.token, {
      metodo: 'PUT',
      caminho: '/preferencias',
      corpo: { ...atual, toleranciaDias: 7, usarLlm: !atual.usarLlm },
    });
    expect(r.status).toBe(200);
    expect(await json(await pedirComo(app, a.token, ler))).toEqual(antes);
    expect((await json<{ toleranciaDias: number }>(await pedirComo(app, b.token, ler))).toleranciaDias).toBe(
      7,
    );
  });
});
