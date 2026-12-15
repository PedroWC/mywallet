import { describe, expect, test } from 'bun:test';
import { montarCsvAnual, nomeArquivoAnual } from './csv-anual';
import { relatorio } from './testes-anual';

describe('montarCsvAnual (HU-26 #2)', () => {
  test('BOM, cabeçalho, 12 meses e total (14 linhas), meta nula vazia', () => {
    const csv = montarCsvAnual(relatorio());
    expect(csv.startsWith('﻿')).toBe(true);
    const linhas = csv.replace('﻿', '').trim().split('\r\n');
    expect(linhas.length).toBe(14);
    expect(linhas[0]).toBe(
      'Mês;Receitas;Despesas;Reserva (aportes);Retiradas da reserva;Saldo;Meta da reserva',
    );
    expect(linhas[12]).toBe('12/2026;6802,50;3000,00;123,40;0,00;3679,10;');
    expect(linhas[13]?.startsWith('Total;6802,50;')).toBe(true);
  });

  test('saldo negativo e meta não nula', () => {
    const r = relatorio();
    r.meses = r.meses.map((m) =>
      m.competencia === '2026-12' ? { ...m, saldo: -5000, metaReserva: 50000 } : m,
    );
    const linhas = montarCsvAnual(r).replace('\uFEFF', '').trim().split('\r\n');
    expect(linhas[12]).toBe('12/2026;6802,50;3000,00;123,40;0,00;-50,00;500,00');
  });

  test('nome do arquivo', () => {
    expect(nomeArquivoAnual(2026)).toBe('relatorio-anual-2026.csv');
  });
});
