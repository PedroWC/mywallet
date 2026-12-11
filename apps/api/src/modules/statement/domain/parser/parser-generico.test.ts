import { describe, expect, test } from 'bun:test';
import { Competencia } from '../../../../shared-kernel';
import { diferencaDaExtracao } from '../fatura';
import { ParserGenerico } from './parser-generico';

const texto = (total: string) =>
  [
    'Fatura do cartão',
    'Vencimento: 10/01/2027',
    'Fechamento 03/01/2027',
    'Período 04/12 a 03/01',
    '15/12 COMPER 45,90',
    '20/12 GTA6 03/04 R$ 112,47',
    '02/01 ESTORNO LOJA -20,00',
    '03/01 PAGAMENTO RECEBIDO 1.000,00-',
    '28/12 SALDO ANTERIOR 1.000,00',
    `Total da fatura ${total}`,
  ].join('\n');
const ctx = { competencia: Competencia.de(2027, 1) };

describe('ParserGenerico (Q-01, RN-FAT-03/04/13)', () => {
  const p = new ParserGenerico();
  test('extrai itens, total e datas com virada de ano', () => {
    const f = p.extrair(texto('R$ 138,37'), ctx);
    expect(f.emissor).toBe('GENERICO');
    expect(f.itens.map((i) => i.data)).toEqual([
      '2026-12-15',
      '2026-12-20',
      '2027-01-02',
      '2027-01-03',
      '2026-12-28',
    ]);
    expect(f.itens.map((i) => i.valor)).toEqual([4590, 11247, -2000, -100000, 100000]);
    expect(f.itens[1]).toMatchObject({ parcelaNumero: 3, parcelaTotal: 4, descricao: 'GTA6 03/04' });
    expect(f.itens.map((i) => i.categoriaItem)).toEqual([
      'COMPRA',
      'COMPRA',
      'ESTORNO',
      'PAGAMENTO',
      'PAGAMENTO',
    ]);
    expect(f.totalFatura).toBe(13837);
    expect(f.dataVencimento).toBe('2027-01-10');
    expect(f.dataFechamento).toBe('2027-01-03');
    expect(diferencaDaExtracao(f)).toBe(0);
  });
  test('diferença quando o total não bate', () => {
    expect(diferencaDaExtracao(p.extrair(texto('R$ 140,00'), ctx))).toBe(163);
  });
  test('suporta', () => {
    expect(p.suporta(texto('R$ 138,37'))).toBe(true);
    expect(p.suporta('15/12 COMPER 45,90')).toBe(false);
    expect(p.suporta('Total da fatura R$ 10,00')).toBe(false);
    expect(p.suporta('')).toBe(false);
  });
  test('extrair sem suporte lança RangeError', () => {
    expect(() => p.extrair('', ctx)).toThrow(RangeError);
  });
  test('linha com data inválida é ignorada', () => {
    const f = p.extrair('31/02 X 1,00\n15/12 COMPER 45,90\nTotal da fatura 45,90', ctx);
    expect(f.itens).toHaveLength(1);
  });

  test('desempenho: linha com 20 mil espaços (rodada 1)', () => {
    const t0 = performance.now();
    p.extrair(
      `15/12 COMPER 45,90\n15/12 X${' '.repeat(20000)}y\n15/12${' '.repeat(20000)}Z 1,00\nTotal da fatura 45,90`,
      ctx,
    );
    expect(performance.now() - t0).toBeLessThan(50);
  });
  test('vencimento e fechamento na mesma linha', () => {
    const f = p.extrair(
      'Fechamento 03/01/2027   Vencimento 10/01/2027\n15/12 COMPER 45,90\nTotal da fatura 45,90',
      ctx,
    );
    expect(f.dataFechamento).toBe('2027-01-03');
    expect(f.dataVencimento).toBe('2027-01-10');
  });
  test('menos unicode', () => {
    const f = p.extrair(
      '02/01 ESTORNO LOJA \u221220,00\n03/01 OUTRO \u2013 R$ 5,00\n04/01 X 3,00\u2014\nTotal da fatura 1,00',
      ctx,
    );
    expect(f.itens.map((i) => i.valor)).toEqual([-2000, -500, -300]);
  });
  test('total: ignora "anterior" e usa o primeiro valor', () => {
    const f = p.extrair(
      'Total da fatura anterior 999,00\n15/12 COMPER 45,90\nTotal da fatura R$ 45,90 mínimo 10,00',
      ctx,
    );
    expect(f.totalFatura).toBe(4590);
  });
  test('linha que começa com data é item antes de total', () => {
    const f = p.extrair('15/12 TOTAL A PAGAR LOJA 45,90\nTotal da fatura 45,90', ctx);
    expect(f.itens).toHaveLength(1);
  });
  test('robustez: colunas com espaços, R$ colado, dd/mm/aaaa, CRLF', () => {
    const f = p.extrair(
      '15/12    COMPER     45,90\r\n20/12/2026 LOJA R$112,47\r\nTotal da fatura R$ 158,37\r\n',
      ctx,
    );
    expect(f.itens.map((i) => [i.data, i.descricao, i.valor])).toEqual([
      ['2026-12-15', 'COMPER', 4590],
      ['2026-12-20', 'LOJA', 11247],
    ]);
    expect(f.totalFatura).toBe(15837);
  });
});
