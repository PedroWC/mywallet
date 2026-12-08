import { describe, expect, test } from 'bun:test';
import { PALAVRAS_ESTORNO_PADRAO, PALAVRAS_RECEITA_PADRAO } from '@extrato/shared';
import { classificarNegativo } from './classificacao';

const padrao = { receita: PALAVRAS_RECEITA_PADRAO, estorno: PALAVRAS_ESTORNO_PADRAO };

describe('classificarNegativo (RN-IMP-03)', () => {
  test('HU-25 #3 / RN-IMP-03: salário vira RECEITA', () => {
    expect(classificarNegativo('Salário dezembro', null, padrao)).toEqual({
      tipo: 'RECEITA',
      ambiguo: false,
    });
  });

  test('HU-25 #3 / RN-IMP-03: cashback vira ESTORNO', () => {
    expect(classificarNegativo('Cashback C6', null, padrao)).toEqual({ tipo: 'ESTORNO', ambiguo: false });
  });

  test('HU-25 #3: sem palavra-chave → ESTORNO ambíguo', () => {
    expect(classificarNegativo('Pix João', null, padrao)).toEqual({ tipo: 'ESTORNO', ambiguo: true });
  });

  test('palavra na observação conta e receita vence estorno', () => {
    expect(classificarNegativo('Pix', 'Devolução da loja', padrao)).toEqual({
      tipo: 'ESTORNO',
      ambiguo: false,
    });
    expect(classificarNegativo('Reembolso', 'férias', padrao)).toEqual({ tipo: 'RECEITA', ambiguo: false });
  });

  test('palavras editáveis são normalizadas e não mutadas', () => {
    const p = { receita: ['Pró-labore'], estorno: [] };
    expect(classificarNegativo('PRO LABORE nov', null, p)).toEqual({ tipo: 'RECEITA', ambiguo: false });
    expect(p.receita).toEqual(['Pró-labore']);
  });

  test('casa por palavra, não por pedaço', () => {
    expect(classificarNegativo('Bolsas Ltda', null, padrao).ambiguo).toBe(true);
  });
});
