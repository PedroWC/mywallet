import { describe, expect, test } from 'bun:test';
import { corpoDeEdicao } from './TabelaLancamentos';
import { lancamento } from './testes-lancamentos';

describe('T2-O3 #10 edição de valor em lançamento dividido', () => {
  test('CA-D21 o novo valor reescala a divisão e a soma fecha', () => {
    const l = lancamento({
      valor: 1000,
      divisao: [
        { responsavelId: 1, nome: 'Eu', valor: 600 },
        { responsavelId: 2, nome: 'Ana', valor: 400 },
      ],
    });
    const corpo = corpoDeEdicao(l, 'valor', '20,00');
    if (typeof corpo === 'string') throw new Error(corpo);
    expect(corpo.divisao).toEqual([
      { responsavelId: 1, valor: 1200 },
      { responsavelId: 2, valor: 800 },
    ]);
  });

  test('sem divisão o corpo não leva o campo', () => {
    const corpo = corpoDeEdicao(lancamento(), 'valor', '20,00');
    if (typeof corpo === 'string') throw new Error(corpo);
    expect(corpo.divisao).toBeUndefined();
  });
});
