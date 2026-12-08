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
});
