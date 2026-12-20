import { describe, expect, test } from 'bun:test';
import { montarCategoriasDoAno, variacaoPercentual } from './categorias-do-ano';

const L = (categoriaId: number | null, nome: string | null, mes: number, total: number) => ({
  categoriaId,
  nome,
  mes,
  total,
});

describe('T2-O2 CA-02/CA-03: categorias ao longo do ano', () => {
  test('CA-02: monta 12 meses por categoria, ordena pelo total e soma os totais por mês', () => {
    const r = montarCategoriasDoAno(2026, [
      L(1, 'Mercado', 1, 10000),
      L(1, 'Mercado', 3, 25000),
      L(2, 'Lazer', 1, 50000),
      L(null, null, 3, 1234),
    ]);
    expect(r.categorias.map((c) => c.nome)).toEqual(['Lazer', 'Mercado']);
    expect(r.categorias[1]?.meses).toEqual([10000, 0, 25000, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(r.categorias[1]?.total).toBe(35000);
    expect(r.semCategoria.total).toBe(1234);
    expect(r.semCategoria.meses[2]).toBe(1234);
    expect(r.totaisPorMes[0]).toBe(60000);
    expect(r.totaisPorMes[2]).toBe(26234);
  });

  test('CA-03: sem lançamentos devolve zeros e nenhuma categoria', () => {
    const r = montarCategoriasDoAno(2026, []);
    expect(r.categorias).toEqual([]);
    expect(r.semCategoria.total).toBe(0);
    expect(r.totaisPorMes).toEqual(new Array(12).fill(0));
  });

  test('CA-02: a soma das categorias e da linha sem categoria é o total do mês (propriedade, 300 casos)', () => {
    let semente = 20261219;
    const proximo = (max: number): number => {
      semente = (semente * 1664525 + 1013904223) % 4294967296;
      return semente % max;
    };
    for (let caso = 0; caso < 300; caso++) {
      const linhas = Array.from({ length: proximo(40) }, () => {
        const id = [1, 2, 3, null][proximo(4)] ?? null;
        return L(id, id === null ? null : `C${id}`, 1 + proximo(12), proximo(1100000) - 100000);
      });
      const r = montarCategoriasDoAno(2026, linhas);
      for (let m = 0; m < 12; m++) {
        const soma = r.categorias.reduce((s, c) => s + (c.meses[m] ?? 0), 0) + (r.semCategoria.meses[m] ?? 0);
        expect(soma).toBe(r.totaisPorMes[m] ?? Number.NaN);
      }
    }
  });
});

describe('T2-O2 CA-05: variação percentual', () => {
  const m = (...v: number[]) => [...v, ...new Array(12 - v.length).fill(0)];
  test('mês anterior zerado vira null', () => {
    expect(variacaoPercentual(m(0, 5000))).toBeNull();
  });
  test('100 para 150 é 50%', () => {
    expect(variacaoPercentual(m(10000, 15000))).toBe(50);
  });
  test('usa o último mês com valor e compara com o imediatamente anterior', () => {
    expect(variacaoPercentual(m(10000, 5000, 0, 0))).toBe(-50);
  });
  test('sem valor ou só o janeiro é null', () => {
    expect(variacaoPercentual(m())).toBeNull();
    expect(variacaoPercentual(m(7000))).toBeNull();
  });
});
