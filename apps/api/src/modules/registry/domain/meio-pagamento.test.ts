import { describe, expect, test } from 'bun:test';
import { validarMeio } from './meio-pagamento';

describe('validarMeio (RN-CAD-02)', () => {
  test('crédito sem fechamento falha', () => {
    const r = validarMeio({
      nome: 'C6',
      tipo: 'CREDITO',
      diaFechamento: null,
      diaVencimento: 17,
      emissor: 'C6',
    });
    expect(!r.ok && r.erro.code).toBe('MEIO_CREDITO_SEM_DIAS');
  });
  test('fechamento 32 falha', () => {
    const r = validarMeio({
      nome: 'C6',
      tipo: 'CREDITO',
      diaFechamento: 32,
      diaVencimento: 17,
      emissor: 'C6',
    });
    expect(!r.ok && r.erro.code).toBe('MEIO_CREDITO_SEM_DIAS');
  });
  test('crédito sem emissor vira GENERICO', () => {
    const r = validarMeio({
      nome: 'X',
      tipo: 'CREDITO',
      diaFechamento: 10,
      diaVencimento: 17,
      emissor: null,
    });
    expect(r.ok && r.valor.emissor).toBe('GENERICO');
  });
  test('PIX zera dias e emissor', () => {
    const r = validarMeio({
      nome: 'Pix',
      tipo: 'PIX',
      diaFechamento: 10,
      diaVencimento: null,
      emissor: 'C6',
    });
    expect(r.ok && [r.valor.diaFechamento, r.valor.diaVencimento, r.valor.emissor]).toEqual([
      null,
      null,
      null,
    ]);
  });
  test('nome inválido falha', () => {
    const r = validarMeio({
      nome: ' ',
      tipo: 'PIX',
      diaFechamento: null,
      diaVencimento: null,
      emissor: null,
    });
    expect(!r.ok && r.erro.code).toBe('NOME_INVALIDO');
  });
});
