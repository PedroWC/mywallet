import { describe, expect, test } from 'bun:test';
import { verificarUltimoAdmin } from './ultimo-admin';

describe('verificarUltimoAdmin (RN-USR-07)', () => {
  test('falha quando é o único admin ativo', () => {
    const r = verificarUltimoAdmin({ id: 1, papel: 'ADMIN', status: 'ATIVO' }, [1]);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erro.code).toBe('ULTIMO_ADMIN');
      expect(r.erro.mensagem).toBe('O sistema precisa de ao menos um administrador ativo.');
    }
  });
  test('passa com outro admin ativo', () => {
    expect(verificarUltimoAdmin({ id: 1, papel: 'ADMIN', status: 'ATIVO' }, [1, 2]).ok).toBe(true);
  });
  test('passa para USER', () => {
    expect(verificarUltimoAdmin({ id: 5, papel: 'USER', status: 'ATIVO' }, [1]).ok).toBe(true);
  });
  test('passa para admin já bloqueado', () => {
    expect(verificarUltimoAdmin({ id: 1, papel: 'ADMIN', status: 'BLOQUEADO' }, [1]).ok).toBe(true);
  });
});
