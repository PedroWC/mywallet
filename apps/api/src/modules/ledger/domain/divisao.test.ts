import { describe, expect, test } from 'bun:test';
import { validarDivisao } from './divisao';

const base = { tipo: 'DESPESA', valor: 10000, responsavelId: 1 } as const;
const partes = (...v: [number, number][]) => v.map(([responsavelId, valor]) => ({ responsavelId, valor }));
const codigo = (r: ReturnType<typeof validarDivisao>) => (r.ok ? null : r.erro.code);

describe('validarDivisao (T2-O3 #10, RN-DIV-01, RN-DIV-06)', () => {
  test('T2-O3 #10 CA-D01: duas partes que somam o valor e incluem o principal são válidas', () => {
    expect(validarDivisao(base, partes([1, 5000], [2, 5000])).ok).toBe(true);
  });

  test('T2-O3 #10 CA-D02: soma diferente do total → DIVISAO_SOMA_INVALIDA', () => {
    expect(codigo(validarDivisao(base, partes([1, 5000], [2, 4999])))).toBe('DIVISAO_SOMA_INVALIDA');
    expect(codigo(validarDivisao(base, partes([1, 5000], [2, 5001])))).toBe('DIVISAO_SOMA_INVALIDA');
  });

  test('T2-O3 #10 CA-D06: responsável repetido → DIVISAO_RESPONSAVEL_REPETIDO', () => {
    expect(codigo(validarDivisao(base, partes([1, 5000], [1, 5000])))).toBe('DIVISAO_RESPONSAVEL_REPETIDO');
  });

  test('T2-O3 #10 CA-D16: menos de duas partes → DIVISAO_MINIMO_DOIS', () => {
    expect(codigo(validarDivisao(base, partes([1, 10000])))).toBe('DIVISAO_MINIMO_DOIS');
    expect(codigo(validarDivisao(base, []))).toBe('DIVISAO_MINIMO_DOIS');
  });

  test('T2-O3 #10 CA-D18: o responsável principal fora das partes → DIVISAO_PRINCIPAL_AUSENTE', () => {
    expect(codigo(validarDivisao(base, partes([2, 5000], [3, 5000])))).toBe('DIVISAO_PRINCIPAL_AUSENTE');
  });

  test('T2-O3 #10 CA-D20: receita e aporte não se dividem; estorno sim', () => {
    expect(codigo(validarDivisao({ ...base, tipo: 'RECEITA' }, partes([1, 5000], [2, 5000])))).toBe(
      'LANCAMENTO_CAMPO_NAO_APLICAVEL',
    );
    expect(codigo(validarDivisao({ ...base, tipo: 'APORTE_RESERVA' }, partes([1, 5000], [2, 5000])))).toBe(
      'LANCAMENTO_CAMPO_NAO_APLICAVEL',
    );
    expect(validarDivisao({ ...base, tipo: 'ESTORNO' }, partes([1, 5000], [2, 5000])).ok).toBe(true);
  });

  test('parte zerada ou negativa é recusada', () => {
    expect(codigo(validarDivisao(base, partes([1, 10000], [2, 0])))).toBe('DIVISAO_SOMA_INVALIDA');
  });
});
