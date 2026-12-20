import { describe, expect, test } from 'bun:test';
import type { ProjecaoDto } from '@extrato/shared';
import { montarLedger } from '../../support/ledger-http';

const corpo = async <T>(res: Response) => (await res.json()) as T;
type Ledger = Awaited<ReturnType<typeof montarLedger>>;

/** Relógio em 2026-08-15 (competência atual 2026-08). */
async function montar() {
  const l = await montarLedger();
  l.relogio.definir('2026-08-15T15:00:00Z');
  return l;
}

const fixo = (l: Ledger, extra: Record<string, unknown>) =>
  l.pedir('POST', '/recorrencias', {
    descricao: 'Aluguel',
    valorPadrao: 100000,
    diaMes: 5,
    meioPagamentoId: l.contaPropria,
    responsavelId: l.titular,
    inicioCompetencia: '2026-08',
    ...extra,
  });

describe('GET /projecao (T2-O2 #2)', () => {
  test('CA-07/CA-08: soma parcelas e fixos; pausado e futuro não entram antes da hora', async () => {
    const l = await montar();
    expect(
      (
        await l.pedir('POST', '/parcelamentos', {
          estabelecimento: 'Geladeira',
          valorParcela: 11247,
          totalParcelas: 4,
          dataCompra: '2026-06-25',
          meioPagamentoId: l.credito,
          responsavelId: l.titular,
        })
      ).status,
    ).toBe(201);
    expect((await fixo(l, {})).status).toBe(201);
    expect((await fixo(l, { descricao: 'Salário', tipo: 'RECEITA', valorPadrao: 500000 })).status).toBe(201);
    expect(
      (await fixo(l, { descricao: 'Academia', valorPadrao: 8000, inicioCompetencia: '2026-10' })).status,
    ).toBe(201);

    const res = await l.pedir('GET', '/projecao?meses=4');
    expect(res.status).toBe(200);
    const p = await corpo<ProjecaoDto>(res);
    expect(p.estimativa).toBe(true);
    expect(p.meses.map((m) => m.competencia)).toEqual(['2026-08', '2026-09', '2026-10', '2026-11']);
    expect(p.meses[0]).toMatchObject({ parcelas: 11247, fixosDespesa: 100000, fixosReceita: 500000 });
    expect(p.meses[0]?.sobra).toBe(500000 - 111247);
    expect(p.meses[2]).toMatchObject({ parcelas: 11247, fixosDespesa: 108000 });
    expect(p.meses[3]).toMatchObject({ parcelas: 0, fixosDespesa: 108000, comprometido: 108000 });
  });

  test('CA-10: meses fora de 3 a 12 responde 400; sem meses vale 6', async () => {
    const l = await montar();
    for (const m of ['2', '13', 'abc']) {
      const res = await l.pedir('GET', `/projecao?meses=${m}`);
      expect(res.status, m).toBe(400);
      expect((await corpo<{ code: string }>(res)).code).toBe('ENTRADA_INVALIDA');
    }
    expect((await corpo<ProjecaoDto>(await l.pedir('GET', '/projecao'))).meses).toHaveLength(6);
  });

  test('CA-11: outro usuário não vê os fixos nem as parcelas do primeiro', async () => {
    const l = await montar();
    await fixo(l, {});
    const b = await l.novoUsuario('Bia Projecao');
    const p = await corpo<ProjecaoDto>(await b.pedir('GET', '/projecao'));
    expect(p.meses.every((m) => m.comprometido === 0 && m.fixosReceita === 0)).toBe(true);
  });
});
