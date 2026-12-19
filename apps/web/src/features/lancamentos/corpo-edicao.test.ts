import { describe, expect, test } from 'bun:test';
import type { LancamentoDto } from '@extrato/shared';
import { corpoDeEdicao } from './TabelaLancamentos';

describe('corpoDeEdicao: categoria com abastecimento (RN-VEI-02)', () => {
  test('não troca a categoria na célula quando há abastecimento', () => {
    const l = {
      tipo: 'DESPESA',
      valor: 1000,
      estabelecimento: 'Posto',
      data: '2026-12-01',
      meioPagamento: { id: 1 },
      responsavel: { id: 1 },
      categoria: { id: 5 },
      observacao: null,
      pagoComReserva: false,
      abastecimento: { odometroKm: 1 },
    } as unknown as LancamentoDto;
    expect(typeof corpoDeEdicao(l, 'categoria', '7')).toBe('string');
    expect(typeof corpoDeEdicao({ ...l, abastecimento: null }, 'categoria', '7')).toBe('object');
  });
});
