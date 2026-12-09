import { describe, expect, test } from 'bun:test';
import { ehViolacaoDoIndice } from './erros-oracle';

const erro = (errorNum: number, message: string) => Object.assign(new Error(message), { errorNum });

describe('ehViolacaoDoIndice', () => {
  test('ORA-00001 com o nome do índice, sem diferenciar caixa', () => {
    const e = erro(1, 'ORA-00001: unique constraint (EXTRATO.UX_LANC_RECORRENCIA_COMP) violated');
    expect(ehViolacaoDoIndice(e, 'ux_lanc_recorrencia_comp')).toBe(true);
    expect(ehViolacaoDoIndice(e, 'UX_LANC_PARCELA')).toBe(false);
  });
  test('outro código ou valor não-erro', () => {
    expect(ehViolacaoDoIndice(erro(2292, 'UX_LANC_PARCELA'), 'UX_LANC_PARCELA')).toBe(false);
    expect(ehViolacaoDoIndice(null, 'X')).toBe(false);
  });
  test('erro de lote (batchErrors no modo Thin) sem errorNum: reconhece pelo prefixo ORA-00001', () => {
    const lote = new Error('ORA-00001: unique constraint (EXTRATO.UX_LANC_CHAVE_IMPORTACAO) violated');
    expect(ehViolacaoDoIndice(lote, 'UX_LANC_CHAVE_IMPORTACAO')).toBe(true);
    expect(
      ehViolacaoDoIndice(new Error('ORA-12899: UX_LANC_CHAVE_IMPORTACAO'), 'UX_LANC_CHAVE_IMPORTACAO'),
    ).toBe(false);
  });
});
