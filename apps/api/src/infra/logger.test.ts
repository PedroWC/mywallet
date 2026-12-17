import { describe, expect, test } from 'bun:test';
import { criarLogger } from './logger';

function registrar(err: unknown): string {
  const linhas: string[] = [];
  criarLogger('error', { write: (l: string) => linhas.push(l) }).error({ err }, 'erro');
  return linhas.join('');
}

describe('logger (RNF-09)', () => {
  test('erro do PostgreSQL vai só com código e nomes; nada dos valores da linha', () => {
    const erro = Object.assign(new Error('invalid input: "PARC 01/03" 45.90'), {
      severity: 'ERROR',
      code: '23514',
      constraint: 'ck_fatura_item_descricao_normalizada_preenchido',
      table: 'fatura_item',
      detail: 'Failing row contains (7, PARC 01/03 ***, 45.90).',
      where: 'COPY linha 45.90',
    });
    const saida = registrar(erro);
    expect(saida).not.toContain('45.90');
    expect(saida).not.toContain('PARC');
    expect(saida).toContain('23514');
    expect(saida).toContain('ck_fatura_item_descricao_normalizada_preenchido');
    expect(saida).toContain('fatura_item');
  });

  test('erro comum mantém mensagem e pilha', () => {
    const saida = registrar(new Error('falhou o envio'));
    expect(saida).toContain('falhou o envio');
    expect(saida).toContain('at ');
  });
});
