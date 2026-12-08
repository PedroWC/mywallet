import { describe, expect, test } from 'bun:test';
import { type Preferencias, validarPreferencias } from './parametros';

const base: Preferencias = {
  toleranciaDias: 3,
  fuso: 'America/Campo_Grande',
  modoOrcamento: false,
  incluirTerceirosNoSaldo: false,
  usarLlm: false,
};

describe('validarPreferencias', () => {
  test('tolerância 11 falha', () => {
    expect(validarPreferencias({ ...base, toleranciaDias: 11 }).ok).toBe(false);
  });
  test('fuso válido passa', () => {
    expect(validarPreferencias({ ...base, fuso: 'America/Sao_Paulo' }).ok).toBe(true);
  });
  test('fuso inválido', () => {
    const r = validarPreferencias({ ...base, fuso: 'Marte/Olimpo' });
    expect(!r.ok && r.erro.code).toBe('FUSO_INVALIDO');
  });
});
