import { describe, expect, test } from 'bun:test';
import { copyFile, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aplicarMigracoes } from '../../../src/infra/postgres/migrador';
import { criarPool } from '../../../src/infra/postgres/pool';
import { obterBancoDeTeste } from '../../support/postgres';

const MIGRACOES = join(import.meta.dir, '../../../../../db/migrations');
const TABELAS = [
  'aceite_termos',
  'cadastro_pendente',
  'configuracao_cadastro',
  'limite_de_taxa',
  'lista_de_espera',
];

describe('T2-O6: migração 012 sobre dados da 011 e caminho de volta', () => {
  test('T2-O6 CA-C01: o cadastro nasce fechado, nada se perde e o caminho de volta do cabeçalho funciona', async () => {
    const { url, pool } = await obterBancoDeTeste();
    const nome = `migracao_${crypto.randomUUID().slice(0, 8)}`;
    await pool.query(`CREATE DATABASE ${nome}`);
    const alvo = criarPool(url.replace(/\/[^/]+$/, `/${nome}`), { max: 2 });
    const dir = await mkdtemp(join(tmpdir(), 'migracao-'));
    try {
      const todas = (await readdir(MIGRACOES)).filter((f) => f.endsWith('.sql')).sort();
      for (const a of todas.filter((f) => f < '012')) await copyFile(join(MIGRACOES, a), join(dir, a));
      await aplicarMigracoes(alvo, dir);
      await alvo.query(
        "INSERT INTO usuario (email, nome, senha_hash) VALUES ('a@teste.dev', 'A', 'h'), ('b@teste.dev', 'B', 'h')",
      );
      const arquivo = todas.find((f) => f.startsWith('012_')) as string;
      await copyFile(join(MIGRACOES, arquivo), join(dir, arquivo));
      await aplicarMigracoes(alvo, dir);

      const config = await alvo.query('SELECT modo, limite_usuarios FROM configuracao_cadastro');
      expect(config.rows).toEqual([{ modo: 'FECHADO', limite_usuarios: null }]);
      const usuarios = async () => (await alvo.query('SELECT 1 FROM usuario')).rowCount;
      expect(await usuarios()).toBe(2);
      const existentes = async () =>
        (
          await alvo.query<{ t: string }>(
            'SELECT table_name AS t FROM information_schema.tables WHERE table_name = ANY($1) ORDER BY 1',
            [TABELAS],
          )
        ).rows.map((l) => l.t);
      expect(await existentes()).toEqual(TABELAS);

      const cabecalho = await readFile(join(MIGRACOES, arquivo), 'utf8');
      const volta = [...cabecalho.matchAll(/^--\s+(DROP TABLE[^;]*;.*)$/gm)].map((m) => m[1]).join('\n');
      expect(volta).toContain('DROP TABLE');
      await alvo.query(volta);
      expect(await existentes()).toEqual([]);
      expect(await usuarios()).toBe(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
      await alvo.end();
      await pool.query(`DROP DATABASE IF EXISTS ${nome}`);
    }
  });
});
