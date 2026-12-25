import { describe, expect, test } from 'bun:test';
import { faltasParaRenovar } from './condicoes-de-venda';

describe('faltasParaRenovar (RN-COB-01)', () => {
  test('COB CA-06, CA-07: a renovação só exige o gateway e o plano padrão com limites', () => {
    expect(faltasParaRenovar(['SMTP', 'TERMOS', 'FORNECEDOR', 'PRECO'])).toEqual([]);
    expect(faltasParaRenovar(['SMTP', 'GATEWAY', 'PLANO_PADRAO'])).toEqual(['GATEWAY', 'PLANO_PADRAO']);
  });
});
