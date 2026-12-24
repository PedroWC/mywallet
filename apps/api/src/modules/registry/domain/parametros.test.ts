import { describe, expect, test } from 'bun:test';
import { type Preferencias, validarPreferencias } from './parametros';

const base: Preferencias = {
  toleranciaDias: 3,
  fuso: 'America/Campo_Grande',
  modoOrcamento: false,
  incluirTerceirosNoSaldo: false,
  usarLlm: false,
  convencaoCompetencia: 'INICIO_CICLO',
  tetoPorCategoria: false,
  pctNecessidades: 50,
  pctDesejos: 30,
  pctPoupanca: 20,
  lembrarFaturas: false,
  lembrarFixos: false,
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
  test('RN-ORC-03 / HU-17 #5: soma diferente de 100 falha', () => {
    const r = validarPreferencias({ ...base, pctNecessidades: 50, pctDesejos: 30, pctPoupanca: 30 });
    expect(!r.ok && r.erro.code).toBe('PERCENTUAIS_INVALIDOS');
    expect(!r.ok && r.erro.mensagem).toBe('Os percentuais precisam somar 100.');
  });
  test('RN-ORC-03: 60/30/10 passa', () => {
    expect(validarPreferencias({ ...base, pctNecessidades: 60, pctDesejos: 30, pctPoupanca: 10 }).ok).toBe(
      true,
    );
  });
});
