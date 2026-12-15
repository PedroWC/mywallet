import { describe, expect, test } from 'bun:test';
import { metaReservaSchema, relatorioAnualQuerySchema, resumoMesQuerySchema } from './esquemas';

describe('resumoMesQuerySchema (RF-MES)', () => {
  test('vazio vale {}', () => {
    expect(resumoMesQuerySchema.parse({})).toEqual({});
  });
  test('competência inválida falha', () => {
    expect(resumoMesQuerySchema.safeParse({ competencia: '2026-13' }).success).toBe(false);
  });
});

describe('metaReservaSchema (RF-RES)', () => {
  test('aceita VALOR, PERCENTUAL e NENHUMA', () => {
    expect(metaReservaSchema.safeParse({ tipo: 'VALOR', valor: 50000 }).success).toBe(true);
    expect(metaReservaSchema.safeParse({ tipo: 'PERCENTUAL', percentual: 10 }).success).toBe(true);
    expect(metaReservaSchema.safeParse({ tipo: 'NENHUMA' }).success).toBe(true);
  });
  test('percentual fora da faixa ou fracionário', () => {
    const msg = (percentual: number) =>
      metaReservaSchema.safeParse({ tipo: 'PERCENTUAL', percentual }).error?.issues[0]?.message;
    expect(msg(0)).toBe('O percentual mínimo é 1%.');
    expect(msg(101)).toBe('O percentual máximo é 100%.');
    expect(msg(12.5)).toBe('Use um percentual inteiro.');
  });
  test('tipo desconhecido falha', () => {
    expect(metaReservaSchema.safeParse({ tipo: 'OUTRA' }).success).toBe(false);
  });
});

describe('relatorioAnualQuerySchema (RF-REL)', () => {
  test('coage o ano', () => {
    expect(relatorioAnualQuerySchema.parse({ ano: '2026' })).toEqual({ ano: 2026 });
  });
  test('ano inválido', () => {
    for (const ano of ['1999', 'abc'])
      expect(relatorioAnualQuerySchema.safeParse({ ano }).error?.issues[0]?.message).toBe('Ano inválido.');
  });
});
