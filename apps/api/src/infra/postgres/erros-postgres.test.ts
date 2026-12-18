import { describe, expect, test } from 'bun:test';
import {
  ehFilhoExistente,
  ehViolacaoDeIntegridade,
  ehViolacaoDoIndice,
  ehViolacaoUnica,
} from './erros-postgres';

const erro = (code: string, constraint?: string) => Object.assign(new Error('x'), { code, constraint });

describe('erros do PostgreSQL', () => {
  test('ehViolacaoUnica reconhece SQLSTATE 23505', () => {
    expect(ehViolacaoUnica(erro('23505'))).toBe(true);
    expect(ehViolacaoUnica(erro('23503'))).toBe(false);
    expect(ehViolacaoUnica(null)).toBe(false);
  });
  test('ehViolacaoDoIndice compara o nome da constraint sem diferenciar caixa', () => {
    const e = erro('23505', 'ux_lanc_recorrencia_comp');
    expect(ehViolacaoDoIndice(e, 'UX_LANC_RECORRENCIA_COMP')).toBe(true);
    expect(ehViolacaoDoIndice(e, 'ux_lanc_parcela')).toBe(false);
  });
  test('ehViolacaoDoIndice exige unicidade', () => {
    expect(ehViolacaoDoIndice(erro('23503', 'ux_lanc_parcela'), 'ux_lanc_parcela')).toBe(false);
    expect(ehViolacaoDoIndice(erro('23505'), 'ux_lanc_parcela')).toBe(false);
    expect(ehViolacaoDoIndice('texto', 'x')).toBe(false);
  });
  test('ehFilhoExistente reconhece SQLSTATE 23503', () => {
    expect(ehFilhoExistente(erro('23503', 'fk_x'))).toBe(true);
    expect(ehFilhoExistente(erro('23505'))).toBe(false);
  });
  test('ehViolacaoDeIntegridade reconhece a classe 23 e nada além dela (M-04)', () => {
    for (const code of ['23514', '23502', '23503', '23505'])
      expect(ehViolacaoDeIntegridade(erro(code))).toBe(true);
    expect(ehViolacaoDeIntegridade(erro('22021'))).toBe(false);
    expect(ehViolacaoDeIntegridade(erro('40001'))).toBe(false);
    expect(ehViolacaoDeIntegridade(new Error('x'))).toBe(false);
    expect(ehViolacaoDeIntegridade(null)).toBe(false);
    expect(ehViolacaoDeIntegridade({ code: 23514 })).toBe(false);
  });
});
