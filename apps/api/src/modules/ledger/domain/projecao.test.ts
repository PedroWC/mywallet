import { describe, expect, test } from 'bun:test';
import { Competencia } from '../../../shared-kernel';
import { projetarMeses } from './projecao';
import type { Recorrencia } from './recorrencia';

const c = (a: number, m: number) => Competencia.de(a, m);
const rec = (extra: Partial<Recorrencia>): Recorrencia => ({
  id: 1,
  descricao: 'Aluguel',
  estabelecimento: 'Aluguel',
  tipo: 'DESPESA',
  valorPadrao: 100000,
  valorVariavel: false,
  diaMes: 5,
  meioPagamentoId: 1,
  responsavelId: 1,
  categoriaId: null,
  ativa: true,
  inicioCompetencia: c(2026, 1),
  fimCompetencia: null,
  ...extra,
});
const base = { atual: c(2026, 12), meses: 3, parcelas: [], recorrencias: [], ultimosValores: new Map() };

describe('projetarMeses (#2)', () => {
  test('CA-07: soma parcelas e fixos de despesa e calcula a sobra pela receita fixa', () => {
    const r = projetarMeses({
      ...base,
      parcelas: [
        { competencia: c(2026, 12), quantidade: 2, total: 30000 },
        { competencia: c(2027, 1), quantidade: 1, total: 10000 },
      ],
      recorrencias: [
        rec({ id: 1, valorPadrao: 100000 }),
        rec({ id: 2, tipo: 'RECEITA', valorPadrao: 500000 }),
      ],
    });
    expect(r.map((m) => m.competencia)).toEqual(['2026-12', '2027-01', '2027-02']);
    expect(r[0]).toMatchObject({ parcelas: 30000, fixosDespesa: 100000, fixosReceita: 500000 });
    expect(r[0]?.comprometido).toBe(130000);
    expect(r[0]?.sobra).toBe(370000);
    expect(r[1]?.sobra).toBe(500000 - 110000);
    expect(r[2]?.parcelas).toBe(0);
  });

  test('CA-08: pausado, encerrado antes ou iniciado depois não entra no mês', () => {
    const r = projetarMeses({
      ...base,
      recorrencias: [
        rec({ id: 1, ativa: false }),
        rec({ id: 2, fimCompetencia: c(2026, 12) }),
        rec({ id: 3, inicioCompetencia: c(2027, 2) }),
        rec({ id: 4, tipo: 'APORTE_RESERVA', valorPadrao: 99999 }),
      ],
    });
    expect(r.map((m) => m.fixosDespesa)).toEqual([100000, 0, 100000]);
    expect(r.every((m) => m.fixosReceita === 0)).toBe(true);
  });

  test('CA-09: valor variável usa o último valor; sem histórico, o padrão', () => {
    const r = projetarMeses({
      ...base,
      meses: 1,
      recorrencias: [
        rec({ id: 1, valorVariavel: true, valorPadrao: 8000 }),
        rec({ id: 2, valorVariavel: true, valorPadrao: 5000 }),
      ],
      ultimosValores: new Map([[1, 9250]]),
    });
    expect(r[0]?.fixosDespesa).toBe(9250 + 5000);
  });

  test('sem nada a projetar devolve meses zerados', () => {
    const r = projetarMeses(base);
    expect(r).toHaveLength(3);
    expect(r.every((m) => m.comprometido === 0 && m.sobra === 0)).toBe(true);
  });
});
