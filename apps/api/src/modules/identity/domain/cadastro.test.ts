import { describe, expect, test } from 'bun:test';
import { type CondicoesDeAbertura, faltasPara, modoEfetivo } from './cadastro';

const pronto: CondicoesDeAbertura = {
  captcha: true,
  termos: true,
  smtp: true,
  limitesDoPlanoPadrao: { lancamentosPorMes: 100 },
};

describe('modo do cadastro (RN-CAD-01, RN-CAD-05, RN-CAD-06)', () => {
  test('T2-O6 CA-C03: lista o que falta para cada modo', () => {
    const nada = { captcha: false, termos: false, smtp: false, limitesDoPlanoPadrao: {} };
    expect(faltasPara('ABERTO', nada)).toEqual(['HCAPTCHA', 'TERMOS', 'SMTP', 'PLANO_PADRAO']);
    expect(faltasPara('LISTA_DE_ESPERA', nada)).toEqual(['HCAPTCHA', 'TERMOS']);
    expect(faltasPara('FECHADO', nada)).toEqual([]);
    expect(faltasPara('ABERTO', pronto)).toEqual([]);
  });

  test('T2-O6 CA-L01: teto atingido vira lista de espera e subir o teto devolve o modo aberto', () => {
    expect(modoEfetivo({ modo: 'ABERTO', limiteUsuarios: 10 }, 9, pronto)).toBe('ABERTO');
    expect(modoEfetivo({ modo: 'ABERTO', limiteUsuarios: 10 }, 10, pronto)).toBe('LISTA_DE_ESPERA');
    expect(modoEfetivo({ modo: 'ABERTO', limiteUsuarios: 11 }, 10, pronto)).toBe('ABERTO');
    expect(modoEfetivo({ modo: 'ABERTO', limiteUsuarios: null }, 999, pronto)).toBe('ABERTO');
    expect(modoEfetivo({ modo: 'FECHADO', limiteUsuarios: null }, 0, pronto)).toBe('FECHADO');
  });

  test('T2-O6 CA-C03: condição perdida depois de aberto não deixa o cadastro sem proteção', () => {
    const aberto = { modo: 'ABERTO', limiteUsuarios: null } as const;
    expect(modoEfetivo(aberto, 0, { ...pronto, captcha: false })).toBe('FECHADO');
    expect(modoEfetivo(aberto, 0, { ...pronto, termos: false })).toBe('FECHADO');
    expect(modoEfetivo(aberto, 0, { ...pronto, smtp: false })).toBe('LISTA_DE_ESPERA');
    expect(modoEfetivo(aberto, 0, { ...pronto, limitesDoPlanoPadrao: {} })).toBe('LISTA_DE_ESPERA');
  });
});
