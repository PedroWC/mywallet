import { describe, expect, test } from 'bun:test';
import type { CategoriasAnuaisDto, ResumoMesDto } from '@extrato/shared';
import { montarLedger } from '../../support/ledger-http';
import { emitirAccessToken } from '../../support/usuarios';

type Ledger = Awaited<ReturnType<typeof montarLedger>>;
type Pedir = Ledger['pedir'];

/** Relógio em 2026-12-15 e token novo emitido depois (o `iat` não pode ficar no futuro). */
async function montar(): Promise<Ledger> {
  const l = await montarLedger();
  l.relogio.definir('2026-12-15T15:00:00Z');
  const token = await emitirAccessToken(l.u, l.relogio);
  const pedir: Pedir = (metodo, caminho, corpo, cabecalhos = {}) =>
    l.app.request(`/api/v1${caminho}`, {
      method: metodo,
      headers: {
        'X-Real-IP': '198.51.100.90',
        Authorization: `Bearer ${token}`,
        ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
        ...cabecalhos,
      },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    });
  return { ...l, pedir };
}

const corpo = async <T>(res: Response) => (await res.json()) as T;

async function lancar(l: Ledger, pedir: Pedir, comp: string, dados: Record<string, unknown>) {
  const res = await pedir('POST', '/lancamentos', {
    estabelecimento: 'Loja',
    data: `${comp}-05`,
    competencia: comp,
    meioPagamentoId: l.contaPropria,
    responsavelId: l.titular,
    ...dados,
  });
  expect(res.status).toBe(201);
}

describe('GET /relatorios/anual/categorias (T2-O2 #3)', () => {
  test('CA-01/02/03: a célula de cada mês é igual ao resumo do mês; estorno desconta; sem categoria à parte', async () => {
    const l = await montar();
    const p = l.pedir;
    await lancar(l, p, '2026-01', { tipo: 'DESPESA', valor: 10000, categoriaId: l.mercado });
    await lancar(l, p, '2026-01', { tipo: 'ESTORNO', valor: 2500, categoriaId: l.mercado });
    await lancar(l, p, '2026-03', { tipo: 'DESPESA', valor: 30000, categoriaId: l.mercado });
    await lancar(l, p, '2026-03', { tipo: 'DESPESA', valor: 4000, categoriaId: l.restaurantes });
    await lancar(l, p, '2026-03', { tipo: 'DESPESA', valor: 999 });
    await lancar(l, p, '2026-03', { tipo: 'RECEITA', valor: 500000 });
    await lancar(l, p, '2025-12', { tipo: 'DESPESA', valor: 77777, categoriaId: l.mercado });

    const res = await p('GET', '/relatorios/anual/categorias?ano=2026');
    expect(res.status).toBe(200);
    const r = await corpo<CategoriasAnuaisDto>(res);
    const mercado = r.categorias.find((c) => c.id === l.mercado);
    expect(mercado?.meses[0]).toBe(7500);
    expect(mercado?.meses[2]).toBe(30000);
    expect(mercado?.total).toBe(37500);
    expect(r.semCategoria.meses[2]).toBe(999);

    for (const mes of [1, 3]) {
      const comp = `2026-${String(mes).padStart(2, '0')}`;
      const s = await corpo<ResumoMesDto>(await p('GET', `/mes/resumo?competencia=${comp}`));
      for (const k of s.porCategoria) {
        const alvo = k.id === null ? r.semCategoria : r.categorias.find((c) => c.id === k.id);
        expect(alvo?.meses[mes - 1], `${comp} ${k.nome}`).toBe(k.total);
      }
      const somaDoMes =
        r.categorias.reduce((a, c) => a + (c.meses[mes - 1] ?? 0), 0) + (r.semCategoria.meses[mes - 1] ?? 0);
      expect(somaDoMes).toBe(r.totaisPorMes[mes - 1] ?? Number.NaN);
    }
  });

  test('CA-04: outro usuário só vê os próprios lançamentos', async () => {
    const l = await montar();
    await lancar(l, l.pedir, '2026-02', { tipo: 'DESPESA', valor: 12345, categoriaId: l.mercado });
    const b = await l.novoUsuario('Bia Isolada');
    const r = await corpo<CategoriasAnuaisDto>(await b.pedir('GET', '/relatorios/anual/categorias?ano=2026'));
    expect(r.categorias).toEqual([]);
    expect(r.semCategoria.total).toBe(0);
    expect(r.totaisPorMes.every((v) => v === 0)).toBe(true);
  });

  test('ano inválido responde 400 ENTRADA_INVALIDA', async () => {
    const l = await montar();
    for (const ano of ['1999', 'abc']) {
      const res = await l.pedir('GET', `/relatorios/anual/categorias?ano=${ano}`);
      expect(res.status).toBe(400);
      expect((await corpo<{ code: string }>(res)).code).toBe('ENTRADA_INVALIDA');
    }
  });
});
