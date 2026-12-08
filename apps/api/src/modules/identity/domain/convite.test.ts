import { describe, expect, test } from 'bun:test';
import { type Convite, expiracaoDoConvite, statusDoConvite } from './convite';

const expiraEm = new Date('2026-12-14T12:00:00Z');
const base: Convite = {
  id: 1,
  email: 'a@b.com',
  papel: 'USER',
  tokenHash: 'h',
  expiraEm,
  criadoPor: 1,
  criadoEm: new Date('2026-12-07T12:00:00Z'),
  usadoEm: null,
  usuarioId: null,
  revogadoEm: null,
};

describe('statusDoConvite', () => {
  test('pendente antes de expirar', () => {
    expect(statusDoConvite(base, new Date('2026-12-14T11:59:59Z'))).toBe('PENDENTE');
  });
  test('agora === expiraEm é EXPIRADO', () => {
    expect(statusDoConvite(base, expiraEm)).toBe('EXPIRADO');
  });
  test('usado vence expirado', () => {
    const c = { ...base, usadoEm: new Date('2026-12-08T00:00:00Z'), usuarioId: 2 };
    expect(statusDoConvite(c, new Date('2027-01-01T00:00:00Z'))).toBe('ACEITO');
  });
  test('revogado', () => {
    const c = { ...base, revogadoEm: new Date('2026-12-08T00:00:00Z') };
    expect(statusDoConvite(c, new Date('2026-12-09T00:00:00Z'))).toBe('REVOGADO');
  });
});

test('expiracaoDoConvite soma dias', () => {
  expect(expiracaoDoConvite(new Date('2026-12-07T12:00:00Z'), 7)).toEqual(expiraEm);
});
