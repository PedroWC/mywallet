import { describe, expect, test } from 'bun:test';
import { parseDatabaseUrl } from './conexao';

describe('parseDatabaseUrl', () => {
  test('decodifica usuário e senha', () => {
    expect(parseDatabaseUrl('oracle://ex%40t:p%3Aw@db:1521/FREEPDB1')).toEqual({
      user: 'ex@t',
      password: 'p:w',
      connectString: 'db:1521/FREEPDB1',
    });
  });

  test('oracles:// (TLS, Autonomous sem wallet) monta o descriptor tcps com validação do DN', () => {
    const r = parseDatabaseUrl(
      'oracles://extrato:s%40nha@adb.sa-saopaulo-1.oraclecloud.com:1522/abc_db_low.adb.oraclecloud.com',
    );
    expect(r.user).toBe('extrato');
    expect(r.password).toBe('s@nha');
    expect(r.connectString).toBe(
      '(description=(retry_count=3)(retry_delay=2)(address=(protocol=tcps)(port=1522)(host=adb.sa-saopaulo-1.oraclecloud.com))(connect_data=(service_name=abc_db_low.adb.oraclecloud.com))(security=(ssl_server_dn_match=yes)))',
    );
  });

  test('oracles:// sem porta usa 1522, a porta TLS do Autonomous', () => {
    expect(parseDatabaseUrl('oracles://u:p@h.exemplo.com/S').connectString).toContain('(port=1522)');
  });

  test('esquema desconhecido é recusado sem ecoar a senha', () => {
    expect(() => parseDatabaseUrl('mysql://u:segredo@h/S')).toThrow(/DATABASE_URL inválida/);
    try {
      parseDatabaseUrl('mysql://u:segredo@h/S');
    } catch (e) {
      expect(String(e)).not.toContain('segredo');
    }
  });
});
