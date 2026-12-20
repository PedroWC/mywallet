import { describe, expect, test } from 'bun:test';
import type { SugestoesDeFixoDto } from '@extrato/shared';
import { montarLedger } from '../../support/ledger-http';

const corpo = async <T>(res: Response) => (await res.json()) as T;
type Ledger = Awaited<ReturnType<typeof montarLedger>>;

/** Relógio em 2026-08-15 (competência atual 2026-08). */
async function montar() {
  const l = await montarLedger();
  l.relogio.definir('2026-08-15T15:00:00Z');
  return l;
}

const avulso = async (l: Ledger, comp: string, estabelecimento: string, valor: number, dia = '05') => {
  const res = await l.pedir('POST', '/lancamentos', {
    tipo: 'DESPESA',
    estabelecimento,
    valor,
    data: `${comp}-${dia}`,
    competencia: comp,
    meioPagamentoId: l.contaPropria,
    responsavelId: l.titular,
  });
  expect(res.status).toBe(201);
};

const sugestoes = async (l: Ledger) =>
  corpo<SugestoesDeFixoDto>(await l.pedir('GET', '/recorrencias/sugestoes'));

describe('GET /recorrencias/sugestoes (T2-O2 #5)', () => {
  test('CA-13: três meses seguidos viram sugestão; mercado frequente e fixo existente, não', async () => {
    const l = await montar();
    for (const [comp, v] of [
      ['2026-06', 4490],
      ['2026-07', 4590],
      ['2026-08', 4690],
    ] as const) {
      await avulso(l, comp, 'Netflix', v);
      await avulso(l, comp, 'Mercado Zé', 8000, '03');
      await avulso(l, comp, 'Mercado Zé', 9000, '17');
      await avulso(l, comp, 'Spotify', 2190);
    }
    const criado = await l.pedir('POST', '/recorrencias', {
      descricao: 'Spotify',
      estabelecimento: 'Spotify',
      valorPadrao: 2190,
      diaMes: 5,
      meioPagamentoId: l.contaPropria,
      responsavelId: l.titular,
      inicioCompetencia: '2026-09',
    });
    expect(criado.status).toBe(201);
    const r = await sugestoes(l);
    expect(r.sugestoes.map((s) => s.estabelecimento)).toEqual(['Netflix']);
    expect(r.sugestoes[0]).toMatchObject({
      valorMediano: 4590,
      meses: ['2026-06', '2026-07', '2026-08'],
      meioPagamentoId: l.contaPropria,
      responsavelId: l.titular,
      diaMes: 5,
    });
  });

  test('CA-14: fixo que subiu 5% ou mais entra em aumentos', async () => {
    const l = await montar();
    const criado = await l.pedir('POST', '/recorrencias', {
      descricao: 'Internet',
      estabelecimento: 'Internet',
      valorPadrao: 10000,
      diaMes: 10,
      meioPagamentoId: l.contaPropria,
      responsavelId: l.titular,
      inicioCompetencia: '2026-07',
    });
    const { id } = await corpo<{ id: number }>(criado);
    expect((await l.pedir('POST', '/recorrencias/geracao', { competencia: '2026-07' })).status).toBe(200);
    const atual = await corpo<Record<string, unknown>>(await l.pedir('GET', `/recorrencias`));
    expect(atual).toBeTruthy();
    const put = await l.pedir('PUT', `/recorrencias/${id}`, {
      descricao: 'Internet',
      estabelecimento: 'Internet',
      valorPadrao: 11000,
      diaMes: 10,
      meioPagamentoId: l.contaPropria,
      responsavelId: l.titular,
      inicioCompetencia: '2026-07',
    });
    expect(put.status).toBe(200);
    expect((await l.pedir('POST', '/recorrencias/geracao', { competencia: '2026-08' })).status).toBe(200);
    const r = await sugestoes(l);
    expect(r.aumentos).toEqual([
      { recorrenciaId: id, descricao: 'Internet', valorAnterior: 10000, valorAtual: 11000, percentual: 10 },
    ]);
  });

  test('CA-16: outro usuário não vê sugestões nem aumentos do primeiro', async () => {
    const l = await montar();
    for (const comp of ['2026-06', '2026-07', '2026-08']) await avulso(l, comp, 'Netflix', 4590);
    expect((await sugestoes(l)).sugestoes).toHaveLength(1);
    const b = await l.novoUsuario('Bia Sugestoes');
    expect(await corpo<SugestoesDeFixoDto>(await b.pedir('GET', '/recorrencias/sugestoes'))).toEqual({
      sugestoes: [],
      aumentos: [],
    });
  });
});
