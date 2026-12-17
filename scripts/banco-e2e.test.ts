import { describe, expect, test } from 'bun:test';
import { hostDaUrlPostgres, validarBancoDeE2e } from './banco-e2e';

describe('validarBancoDeE2e (proteção do test:e2e com POSTGRES_TEST_URL)', () => {
  test('extrai o host', () => {
    expect(hostDaUrlPostgres('postgres://extrato:extrato@localhost:5432/extrato')).toBe('localhost');
    expect(hostDaUrlPostgres('postgresql://u:p@localhost/x')).toBe('localhost');
    expect(hostDaUrlPostgres('postgres://u:p@DB.Exemplo.com:5432/X')).toBe('db.exemplo.com');
    expect(hostDaUrlPostgres('postgres://u:p@[::1]:5432/X')).toBe('[::1]');
    expect(hostDaUrlPostgres('oracle://u:p@localhost:1521/X')).toBeNull();
  });
  test('aceita host local', () => {
    expect(validarBancoDeE2e('postgres://u:p@localhost:32768/extrato', {})).toBeNull();
    expect(validarBancoDeE2e('postgres://u:p@127.0.0.1:5432/extrato', {})).toBeNull();
  });
  test('recusa host externo sem opt-in e não vaza a senha', () => {
    const msg = validarBancoDeE2e('postgres://u:segredo@db.exemplo.com:5432/X', {});
    expect(msg).toContain('E2E_PERMITIR_BANCO_EXTERNO=1');
    expect(msg).not.toContain('segredo');
    expect(
      validarBancoDeE2e('postgres://u:p@db.exemplo.com:5432/X', { E2E_PERMITIR_BANCO_EXTERNO: '0' }),
    ).not.toBeNull();
  });
  test('aceita host externo com opt-in', () => {
    expect(
      validarBancoDeE2e('postgres://u:p@db.exemplo.com:5432/X', { E2E_PERMITIR_BANCO_EXTERNO: '1' }),
    ).toBeNull();
  });
  test('recusa URL malformada', () => {
    expect(validarBancoDeE2e('nada', {})).toContain('inválida');
  });
});
