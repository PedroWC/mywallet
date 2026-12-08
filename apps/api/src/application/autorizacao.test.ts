import { describe, expect, test } from 'bun:test';
import { exigirAdmin, exigirAutenticado, permitirAnonimo } from './autorizacao';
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

  test('exigirAdmin: anônimo → não autenticado; USER → proibido; ADMIN passa', () => {
    const a = exigirAdmin(anonimo);
    expect(!a.ok && a.erro.code).toBe('NAO_AUTENTICADO');
    const u = exigirAdmin(user);
    expect(u.ok).toBe(false);
    if (!u.ok) {
      expect(u.erro.tipo).toBe('PROIBIDO');
      expect(u.erro.code).toBe('ACESSO_NEGADO');
      expect(u.erro.mensagem).toBe('Acesso negado.');
    }
    expect(exigirAdmin(admin).ok).toBe(true);
  });
});
