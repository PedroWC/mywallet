import { describe, expect, test } from 'bun:test';
import { limitesDoToken } from './limites-token';

// RN-USR-13 / ADR-15: limites do token de API por papel, com ajuste individual do admin.
describe('limitesDoToken', () => {
  test('CA-L1: usuário comum sem ajuste → 20 por minuto e 300 por dia', () => {
    expect(limitesDoToken({ papel: 'USER', limiteTokenMinuto: null, limiteTokenDia: null })).toEqual({
      porMinuto: 20,
      porDia: 300,
    });
  });

  test('CA-L2: administrador sem ajuste → 100 por minuto e 1000 por dia', () => {
    expect(limitesDoToken({ papel: 'ADMIN', limiteTokenMinuto: null, limiteTokenDia: null })).toEqual({
      porMinuto: 100,
      porDia: 1000,
    });
  });

  test('CA-L3: ajuste individual prevalece sobre o padrão do papel, campo a campo', () => {
    expect(limitesDoToken({ papel: 'ADMIN', limiteTokenMinuto: 5, limiteTokenDia: null })).toEqual({
      porMinuto: 5,
      porDia: 1000,
    });
    expect(limitesDoToken({ papel: 'USER', limiteTokenMinuto: null, limiteTokenDia: 50 })).toEqual({
      porMinuto: 20,
      porDia: 50,
    });
  });

  test('T2-O8 RN-PAP-06: SUPORTE e FINANCEIRO têm os limites do usuário comum', () => {
    const usuario = limitesDoToken({ papel: 'USER', limiteTokenMinuto: null, limiteTokenDia: null });
    for (const papel of ['SUPORTE', 'FINANCEIRO'] as const) {
      expect(limitesDoToken({ papel, limiteTokenMinuto: null, limiteTokenDia: null })).toEqual(usuario);
    }
  });
});
