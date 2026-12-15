import { describe, expect, test } from 'bun:test';
import { Competencia } from '../../../../shared-kernel';
import { categorizar, inferirData, lerValorBRL } from './texto-fatura';

const comp = (s: string) => {
  const [a, m] = s.split('-').map(Number);
  return Competencia.de(a as number, m as number);
};

describe('lerValorBRL (RN-FAT-03)', () => {
  test('positivos', () => {
    expect(lerValorBRL('1.234,56')).toBe(123456);
    expect(lerValorBRL('R$ 1.234,56')).toBe(123456);
  });
  test('negativos', () => {
    for (const s of ['-12,50', '- R$ 12,50', '-R$ 12,50', 'R$ -12,50', '12,50-']) {
      expect(lerValorBRL(s)).toBe(-1250);
    }
  });
  test('menos unicode', () => {
    for (const s of ['\u221212,50', '\u2013 R$ 12,50', '12,50\u2014']) expect(lerValorBRL(s)).toBe(-1250);
  });
  test('rejeita formatos inválidos', () => {
    expect(lerValorBRL('12.50')).toBeNull();
    expect(lerValorBRL('1,5')).toBeNull();
  });
});

describe('inferirData (RN-FAT-04)', () => {
  test('dd/mm usa o ano da competência, mês maior → ano anterior', () => {
    expect(inferirData('15/12', comp('2027-01'))).toBe('2026-12-15');
    expect(inferirData('05/01', comp('2027-01'))).toBe('2027-01-05');
    expect(inferirData('25/06', comp('2026-10'))).toBe('2026-06-25');
  });
  test('data inexistente', () => expect(inferirData('31/02', comp('2026-03'))).toBeNull());
  test('ano explícito', () => {
    expect(inferirData('10/12/26', comp('2027-01'))).toBe('2026-12-10');
    expect(inferirData('10/12/2026', comp('2027-01'))).toBe('2026-12-10');
  });
});

describe('categorizar (RN-FAT-13)', () => {
  test('categorias', () => {
    expect(categorizar('PAGAMENTO RECEBIDO', -100000)).toBe('PAGAMENTO');
    expect(categorizar('SALDO ANTERIOR', 100000)).toBe('PAGAMENTO');
    expect(categorizar('IOF COMPRA INTERNACIONAL', 100)).toBe('ENCARGO');
    expect(categorizar('ANUIDADE 01/12', 1000)).toBe('ANUIDADE');
    expect(categorizar('ESTORNO LOJA', -2000)).toBe('ESTORNO');
    expect(categorizar('COMPER', 4590)).toBe('COMPRA');
  });
  test('RN-FAT-13: crédito que não é pagamento vira ESTORNO, qualquer que seja o rótulo', () => {
    expect(categorizar('ESTORNO ANUIDADE', -3990)).toBe('ESTORNO');
    expect(categorizar('CRED IOF', -123)).toBe('ESTORNO');
    expect(categorizar('ESTORNO DE JUROS', -1200)).toBe('ESTORNO');
  });
  test('RN-FAT-13: PAGAMENTO só com valor ≤ 0 (ou saldo anterior); compra com PGTO no nome é compra', () => {
    expect(categorizar('PGTO CONTA LUZ', 15000)).toBe('COMPRA');
    expect(categorizar('PAGAMENTO EFETUADO LOJA', 2500)).toBe('COMPRA');
    expect(categorizar('PGTO DEBITO AUTOMATICO', -50000)).toBe('PAGAMENTO');
    expect(categorizar('SALDO ANTERIOR', -100)).toBe('PAGAMENTO');
  });
});
