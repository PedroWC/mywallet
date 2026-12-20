import { describe, expect, test } from 'bun:test';
import { paraDuplicar, paraEstornar } from './duplicar';
import { lancamento } from './testes-lancamentos';

describe('paraDuplicar (RF-LAN-10)', () => {
  test('zera data, competência manual, conferência, fatura, parcela e fixo; mantém o resto', () => {
    const origem = lancamento({
      conferido: true,
      aConfirmar: true,
      emFaturaFechada: true,
      competenciaManual: true,
      competencia: '2026-11',
      recorrenciaId: 4,
      parcela: { parcelamentoId: 9, numero: 2, total: 5 },
      observacao: 'obs',
      pagoComReserva: true,
      categoria: { id: 3, nome: 'Mercado', grupoOrcamento: null },
    });
    const d = paraDuplicar(origem, '2026-12-15');
    expect(d).toMatchObject({
      data: '2026-12-15',
      competenciaManual: false,
      conferido: false,
      aConfirmar: false,
      emFaturaFechada: false,
      parcela: null,
      recorrenciaId: null,
    });
    expect(d.valor).toBe(origem.valor);
    expect(d.estabelecimento).toBe(origem.estabelecimento);
    expect(d.meioPagamento).toEqual(origem.meioPagamento);
    expect(d.responsavel).toEqual(origem.responsavel);
    expect(d.categoria).toEqual(origem.categoria);
    expect(d.observacao).toBe('obs');
    expect(d.pagoComReserva).toBe(true);
  });
});

describe('paraEstornar (T2-O3 F7 CA-11)', () => {
  test('copia valor, meio, categoria e responsável da despesa, vira ESTORNO e zera reserva, fatura e fixo', () => {
    const origem = lancamento({
      tipo: 'DESPESA',
      pagoComReserva: true,
      conferido: true,
      recorrenciaId: 4,
      categoria: { id: 3, nome: 'Mercado', grupoOrcamento: null },
    });
    const e = paraEstornar(origem, '2026-12-15');
    expect(e).toMatchObject({
      tipo: 'ESTORNO',
      data: '2026-12-15',
      pagoComReserva: false,
      conferido: false,
      recorrenciaId: null,
    });
    expect(e.valor).toBe(origem.valor);
    expect(e.meioPagamento).toEqual(origem.meioPagamento);
    expect(e.responsavel).toEqual(origem.responsavel);
    expect(e.categoria).toEqual(origem.categoria);
  });
});
