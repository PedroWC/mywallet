import { describe, expect, test } from 'bun:test';
import { descricaoComParcela, parcelamentoEntradaSchema } from './parcelamentos';

const base = {
  estabelecimento: 'Capacete',
  valorParcela: 11247,
  totalParcelas: 4,
  dataCompra: '2026-06-25',
  meioPagamentoId: 3,
  responsavelId: 1,
};

describe('parcelamentoEntradaSchema (RF-PAR)', () => {
  test('válido, primeiraCompetencia null', () => {
    const r = parcelamentoEntradaSchema.parse(base);
    expect(r.primeiraCompetencia).toBeNull();
    expect(r.categoriaId).toBeNull();
  });
  test.each([1, 121])('totalParcelas %p falha', (totalParcelas) => {
    const r = parcelamentoEntradaSchema.safeParse({ ...base, totalParcelas });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe('Use de 2 a 120 parcelas.');
  });
});

describe('descricaoComParcela (RN-PAR-05)', () => {
  test('com e sem parcela', () => {
    expect(descricaoComParcela('gta6', { numero: 2, total: 4 })).toBe('gta6 2/4');
    expect(descricaoComParcela('gta6', null)).toBe('gta6');
  });
});
