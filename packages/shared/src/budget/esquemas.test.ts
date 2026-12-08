import { describe, expect, test } from 'bun:test';
import { resumoMesQuerySchema } from './esquemas';

describe('resumoMesQuerySchema (RF-MES)', () => {
  test('vazio vale {}', () => {
    expect(resumoMesQuerySchema.parse({})).toEqual({});
  });
  test('competência inválida falha', () => {
    expect(resumoMesQuerySchema.safeParse({ competencia: '2026-13' }).success).toBe(false);
  });
});
