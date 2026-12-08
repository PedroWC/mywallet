import { describe, expect, test } from 'bun:test';
import { ErroDeNegocio, naoEncontrado } from './erros';

describe('ErroDeNegocio', () => {
  test('naoEncontrado tem code e mensagem fixos (RN-ISO-03)', () => {
    const e = naoEncontrado();
    expect(e).toBeInstanceOf(ErroDeNegocio);
    expect(e.tipo).toBe('NAO_ENCONTRADO');
    expect(e.code).toBe('RECURSO_NAO_ENCONTRADO');
    expect(e.mensagem).toBe('Recurso não encontrado.');
  });
  test('guarda detalhes', () => {
    const e = new ErroDeNegocio('VALIDACAO', 'C', 'm', { campo: 'valor' });
    expect(e.detalhes).toEqual({ campo: 'valor' });
  });
});
