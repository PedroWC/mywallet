import { describe, expect, test } from 'bun:test';
import { Competencia } from '../../../shared-kernel';
import type { FaturaListada } from '../domain';
import type { DepsStatement } from './deps';
import { ListarFaturas } from './listar-faturas';

const competencia = (texto: string) => {
  const c = Competencia.parse(texto);
  if (!c.ok) throw new Error('competência inválida');
  return c.valor;
};

const fatura = (id: number, mes: string, totalFatura: number) =>
  ({ id, meioPagamentoId: 7, competencia: competencia(mes), totalFatura }) as FaturaListada;

/** Conta cada ida ao banco; `candidatos` e `vinculadosEmOutrasFaturas` (uma por fatura) não existem aqui. */
function montar(faturas: FaturaListada[], totais: [number, number][]) {
  const chamadas: string[] = [];
  const deps = {
    faturas: () => ({
      listar: async () => {
        chamadas.push('listar');
        return faturas;
      },
      vinculos: async () => {
        chamadas.push('vinculos');
        return [{ lancamentoId: 50, faturaId: 1 }];
      },
    }),
    lancamentos: () => ({
      totaisDasFaturas: async () => {
        chamadas.push('totaisDasFaturas');
        return new Map(totais);
      },
    }),
  } as unknown as DepsStatement<null>;
  const uow = { executar: <T>(f: (cx: null) => Promise<T>) => f(null) };
  return { chamadas, caso: new ListarFaturas<null>(uow as never, deps) };
}

describe('ListarFaturas (S-13, RN-FAT-04)', () => {
  test('o número de consultas não cresce com o número de faturas', async () => {
    const muitas = Array.from({ length: 30 }, (_, i) => fatura(i + 1, '2026-12', 100));
    const m = montar(muitas, []);
    const r = await m.caso.rodar(undefined, { usuarioId: 1 } as never);
    expect(r.ok && r.valor).toHaveLength(30);
    expect(m.chamadas.sort()).toEqual(['listar', 'totaisDasFaturas', 'vinculos']);
  });

  test('total lançado e diferença por fatura; sem lançamento o total é zero', async () => {
    const m = montar([fatura(2, '2026-12', 10000), fatura(1, '2026-11', 5000)], [[2, 7500]]);
    const r = await m.caso.rodar(undefined, { usuarioId: 1 } as never);
    if (!r.ok) throw new Error('deveria listar');
    expect(r.valor.map((f) => [f.id, f.totalLancado, f.diferenca])).toEqual([
      [2, 7500, 2500],
      [1, 0, 5000],
    ]);
  });

  test('sem faturas, não consulta vínculos nem lançamentos', async () => {
    const m = montar([], []);
    const r = await m.caso.rodar(undefined, { usuarioId: 1 } as never);
    expect(r.ok && r.valor).toEqual([]);
    expect(m.chamadas).toEqual(['listar']);
  });
});
