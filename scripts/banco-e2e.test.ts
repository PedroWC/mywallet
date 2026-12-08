import { describe, expect, test } from 'bun:test';
import { hostDaUrlOracle, validarBancoDeE2e } from './banco-e2e';

describe('validarBancoDeE2e (proteção do test:e2e com ORACLE_TEST_URL)', () => {
  test('extrai o host', () => {
    expect(hostDaUrlOracle('oracle://extrato:extrato@localhost:1521/FREEPDB1')).toBe('localhost');
    expect(hostDaUrlOracle('oracle://u:p@DB.Exemplo.com:1521/X')).toBe('db.exemplo.com');
    expect(hostDaUrlOracle('oracle://u:p@[::1]:1521/X')).toBe('[::1]');
    expect(hostDaUrlOracle('postgres://x')).toBeNull();
  });
  test('aceita host local', () => {
    expect(validarBancoDeE2e('oracle://u:p@localhost:32768/FREEPDB1', {})).toBeNull();
    expect(validarBancoDeE2e('oracle://u:p@127.0.0.1:1521/FREEPDB1', {})).toBeNull();
  });
  test('recusa host externo sem opt-in e não vaza a senha', () => {
    const msg = validarBancoDeE2e('oracle://u:segredo@db.exemplo.com:1521/X', {});
    expect(msg).toContain('E2E_PERMITIR_BANCO_EXTERNO=1');
    expect(msg).not.toContain('segredo');
    expect(
      validarBancoDeE2e('oracle://u:p@db.exemplo.com:1521/X', { E2E_PERMITIR_BANCO_EXTERNO: '0' }),
    ).not.toBeNull();
  });
  test('aceita host externo com opt-in', () => {
    expect(
      validarBancoDeE2e('oracle://u:p@db.exemplo.com:1521/X', { E2E_PERMITIR_BANCO_EXTERNO: '1' }),
    ).toBeNull();
  });
  test('recusa URL malformada', () => {
    expect(validarBancoDeE2e('nada', {})).toContain('inválida');
  });
});
