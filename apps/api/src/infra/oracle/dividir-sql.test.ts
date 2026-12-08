import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dividirSql } from './dividir-sql';

describe('dividirSql', () => {
  test('ignora ; em aspas e comentários, descarta COMMIT', () => {
    const texto =
      "CREATE TABLE a (x VARCHAR2(5) DEFAULT 'a;b');\n-- comentário; aqui\nINSERT INTO a VALUES ('x');\nCOMMIT;";
    expect(dividirSql(texto)).toEqual([
      "CREATE TABLE a (x VARCHAR2(5) DEFAULT 'a;b')",
      "INSERT INTO a VALUES ('x')",
    ]);
  });

  test('esquema real 001', () => {
    const texto = readFileSync(join(import.meta.dir, '../../../../../db/migrations/001_schema.sql'), 'utf8');
    const comandos = dividirSql(texto);
    const esperado = (texto.match(/^\s*CREATE (UNIQUE )?(TABLE|INDEX)\b/gim) ?? []).length + 1;
    expect(comandos.length).toBe(esperado);
    for (const c of comandos) {
      expect(c.endsWith(';')).toBe(false);
      expect(c.toUpperCase()).not.toBe('COMMIT');
    }
  });
});
