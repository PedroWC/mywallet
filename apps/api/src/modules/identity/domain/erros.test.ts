import { expect, test } from 'bun:test';
import { loginBloqueado } from './erros';

test('loginBloqueado formata mm:ss e expõe segundos', () => {
  const e = loginBloqueado(899);
  expect(e.mensagem).toBe('Muitas tentativas. Tente de novo em 14:59.');
  expect(e.detalhes?.segundosRestantes).toBe(899);
  expect(e.tipo).toBe('BLOQUEADO');
  expect(e.code).toBe('LOGIN_BLOQUEADO_TEMPORARIAMENTE');
});
