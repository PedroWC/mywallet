import { describe, expect, test } from 'bun:test';
import type { FaturaParser } from './fatura-parser';
import { ParserGenerico } from './parser-generico';
import { ParserRegistry } from './registry';

const texto = '15/12 COMPER 45,90\nTotal da fatura 45,90';
const falso = (suporta: boolean): FaturaParser => ({
  emissor: 'C6',
  suporta: () => suporta,
  extrair: () => ({ emissor: 'C6', totalFatura: 0, dataFechamento: null, dataVencimento: null, itens: [] }),
});

describe('ParserRegistry (Q-01)', () => {
  const generico = new ParserGenerico();
  test('cai no genérico', () =>
    expect(new ParserRegistry([], generico).escolher('C6', texto)).toBe(generico));
  test('sem itens → null', () => expect(new ParserRegistry([], generico).escolher('C6', 'nada')).toBeNull());
  test('específico do emissor que suporta', () => {
    const c6 = falso(true);
    expect(new ParserRegistry([c6], generico).escolher('C6', texto)).toBe(c6);
  });
  test('específico que não suporta cai no genérico', () => {
    expect(new ParserRegistry([falso(false)], generico).escolher('C6', texto)).toBe(generico);
  });
  test('emissor nulo usa o genérico', () => {
    expect(new ParserRegistry([falso(true)], generico).escolher(null, texto)).toBe(generico);
  });
});
