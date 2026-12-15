import { describe, expect, test } from 'bun:test';
import { validarAcerto } from './acerto';

describe('validarAcerto (UC-13 E1, RN-ARE-05)', () => {
  const hoje = '2026-12-10';

  test('UC-13 E1: valor zero ou negativo é VALOR_INVALIDO', () => {
    for (const valor of [0, -1]) {
      const r = validarAcerto({ valor, data: hoje }, hoje);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.erro.code).toBe('VALOR_INVALIDO');
    }
  });

  test('RN-ARE-05: data futura é DATA_INVALIDA, no campo data', () => {
    const r = validarAcerto({ valor: 100, data: '2026-12-11' }, hoje);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erro.code).toBe('DATA_INVALIDA');
      expect(r.erro.mensagem).toBe('A data do acerto não pode ser futura.');
      expect(r.erro.detalhes).toEqual({
        erros: [{ campo: 'data', mensagem: 'A data do acerto não pode ser futura.' }],
      });
    }
  });

  test('RN-ARE-05: hoje e passado são válidos', () => {
    expect(validarAcerto({ valor: 1, data: hoje }, hoje).ok).toBe(true);
    expect(validarAcerto({ valor: 1, data: '2026-01-01' }, hoje).ok).toBe(true);
  });
});
