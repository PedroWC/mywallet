import { describe, expect, test } from 'bun:test';
import { aposFalha, bloqueioTemporario } from './politica-de-login';

const t = new Date('2026-12-07T12:00:00Z');

describe('aposFalha (RN-USR-10)', () => {
  test('incrementa sem bloquear antes da 5ª falha', () => {
    expect(aposFalha({ falhasLogin: 3 }, t)).toEqual({ falhasLogin: 4, bloqueadoAte: null, bloqueou: false });
  });
  test('na 5ª falha zera o contador e bloqueia por 15 min', () => {
    expect(aposFalha({ falhasLogin: 4 }, t)).toEqual({
      falhasLogin: 0,
      bloqueadoAte: new Date('2026-12-07T12:15:00Z'),
      bloqueou: true,
    });
  });
});

describe('bloqueioTemporario', () => {
  const bloqueadoAte = new Date('2026-12-07T12:15:00Z');
  test('ativo: segundos restantes', () => {
    expect(bloqueioTemporario({ bloqueadoAte }, t)).toEqual({ segundosRestantes: 900 });
  });
  test('arredonda para cima', () => {
    expect(bloqueioTemporario({ bloqueadoAte }, new Date('2026-12-07T12:14:59.500Z'))).toEqual({
      segundosRestantes: 1,
    });
  });
  test('no instante exato do fim já não bloqueia', () => {
    expect(bloqueioTemporario({ bloqueadoAte }, bloqueadoAte)).toBeNull();
  });
  test('sem bloqueio', () => {
    expect(bloqueioTemporario({ bloqueadoAte: null }, t)).toBeNull();
  });
});
