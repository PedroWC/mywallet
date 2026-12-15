import { describe, expect, test } from 'bun:test';
import { montarResumoAReceber } from './resumo-texto';
import { extrato } from './testes-a-receber';

describe('montarResumoAReceber (HU-23 #5)', () => {
  test('lista só os movimentos depois do último acerto e termina com a situação', () => {
    const linhas = montarResumoAReceber(extrato()).split('\n');
    expect(linhas[0]).toBe('Resumo de Mãe');
    expect(linhas.some((l) => l.includes('Mercado'))).toBe(false);
    expect(linhas).toContain('10/12/2026  Presente pai 2/4  R$ 350,00');
    expect(linhas.at(-1)).toBe('Mãe deve a você R$ 82,90');
  });

  test('estorno com sinal de menos, em ordem crescente, e situação Você deve', () => {
    const t = montarResumoAReceber(
      extrato({
        saldo: -500,
        situacao: 'VOCE_DEVE',
        movimentos: [
          {
            origem: 'LANCAMENTO',
            id: 2,
            data: '2026-12-09',
            descricao: 'Devolução',
            tipo: 'ESTORNO',
            valor: 500,
            parcela: null,
          },
          {
            origem: 'LANCAMENTO',
            id: 1,
            data: '2026-12-02',
            descricao: 'Pizza',
            tipo: 'DESPESA',
            valor: 1000,
            parcela: null,
          },
        ],
      }),
    );
    const linhas = t.split('\n');
    // −5,00 − (10,00 − 5,00) = −10,00
    expect(linhas[1]).toBe('Saldo anterior −R$ 10,00');
    expect(linhas[2]).toBe('02/12/2026  Pizza  R$ 10,00');
    expect(linhas[3]).toBe('09/12/2026  Devolução  −R$ 5,00');
    expect(linhas.at(-1)).toBe('Você deve a Mãe R$ 5,00');
  });

  test('quitado', () => {
    const t = montarResumoAReceber(extrato({ saldo: 0, situacao: 'QUITADO', movimentos: [] }));
    expect(t.split('\n').at(-1)).toBe('Nada a acertar com Mãe.');
  });

  test('truncado: avisa que mostra só os 200 movimentos mais recentes', () => {
    const linhas = montarResumoAReceber(extrato({ truncado: true })).split('\n');
    expect(linhas[1]).toBe('Mostrando os 200 movimentos mais recentes.');
  });

  test('HU-23 #5: saldo anterior fecha a conta (despesas 300, recebido 100, nova despesa 50 → 200 + 50 = 250)', () => {
    const t = montarResumoAReceber(
      extrato({
        saldo: 25000,
        situacao: 'DEVE_A_VOCE',
        movimentos: [
          {
            origem: 'LANCAMENTO',
            id: 3,
            data: '2026-12-12',
            descricao: 'Farmácia',
            tipo: 'DESPESA',
            valor: 5000,
            parcela: null,
          },
          { origem: 'ACERTO', id: 1, data: '2026-12-10', descricao: null, sentido: 'RECEBIDO', valor: 10000 },
          {
            origem: 'LANCAMENTO',
            id: 2,
            data: '2026-12-05',
            descricao: 'Mercado',
            tipo: 'DESPESA',
            valor: 30000,
            parcela: null,
          },
        ],
      }),
    );
    expect(t.split('\n')).toEqual([
      'Resumo de Mãe',
      'Saldo anterior R$ 200,00',
      '12/12/2026  Farmácia  R$ 50,00',
      'Mãe deve a você R$ 250,00',
    ]);
  });

  test('empate de data: lançamento do mesmo dia do acerto conta antes dele; o corte é pela chave, não pela posição', () => {
    const t = montarResumoAReceber(
      extrato({
        saldo: 2000,
        movimentos: [
          // Fora da ordem da API de propósito: o lançamento do dia vem antes do acerto na lista.
          {
            origem: 'LANCAMENTO',
            id: 99,
            data: '2026-12-10',
            descricao: 'Padaria',
            tipo: 'DESPESA',
            valor: 1500,
            parcela: null,
          },
          { origem: 'ACERTO', id: 1, data: '2026-12-10', descricao: null, sentido: 'RECEBIDO', valor: 10000 },
          {
            origem: 'LANCAMENTO',
            id: 100,
            data: '2026-12-11',
            descricao: 'Uber',
            tipo: 'DESPESA',
            valor: 2000,
            parcela: null,
          },
        ],
      }),
    );
    const linhas = t.split('\n');
    expect(linhas.some((l) => l.includes('Padaria'))).toBe(false);
    expect(linhas).toContain('11/12/2026  Uber  R$ 20,00');
    expect(linhas).toContain('Saldo anterior R$ 0,00');
  });
});
