import { describe, expect, test } from 'bun:test';
import { exigirAutenticado, permitirAnonimo } from './autorizacao';
import type { ContextoExecucao } from './contexto';

const anonimo: ContextoExecucao = { usuarioId: null, papel: null, requestId: 'r' };
const user: ContextoExecucao = { usuarioId: 1, papel: 'USER', requestId: 'r' };
const admin: ContextoExecucao = { usuarioId: 2, papel: 'ADMIN', requestId: 'r' };

describe('autorizacao', () => {
  test('permitirAnonimo sempre ok', () => {
    expect(permitirAnonimo().ok).toBe(true);
  });

  test('exigirAutenticado: anônimo falha, autenticado passa', () => {
    const r = exigirAutenticado(anonimo);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erro.tipo).toBe('NAO_AUTENTICADO');
      expect(r.erro.code).toBe('NAO_AUTENTICADO');
      expect(r.erro.mensagem).toBe('Faça login para continuar.');
    }
    expect(exigirAutenticado(user).ok).toBe(true);
    expect(exigirAutenticado(admin).ok).toBe(true);
  });
});
