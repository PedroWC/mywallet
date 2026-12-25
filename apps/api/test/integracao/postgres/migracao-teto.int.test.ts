import { describe, expect, test } from 'bun:test';
import { copyFile, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aplicarMigracoes } from '../../../src/infra/postgres/migrador';
import { criarPool } from '../../../src/infra/postgres/pool';
import { obterBancoDeTeste } from '../../support/postgres';

const MIGRACOES = join(import.meta.dir, '../../../../../db/migrations');

describe('RN-TET: migração 015 sobre dados da versão anterior e caminho de volta', () => {
  test('TETO CA-11: aplicada e desfeita, nada do que existia se perde e o recurso nasce desligado', async () => {
    const { url, pool } = await obterBancoDeTeste();
    const nome = `migracao_${crypto.randomUUID().slice(0, 8)}`;
    await pool.query(`CREATE DATABASE ${nome}`);
    const alvo = criarPool(url.replace(/\/[^/]+$/, `/${nome}`), { max: 2 });
    const dir = await mkdtemp(join(tmpdir(), 'migracao-'));
    try {
      const todas = (await readdir(MIGRACOES)).filter((f) => f.endsWith('.sql')).sort();
      for (const a of todas.filter((f) => f < '015')) await copyFile(join(MIGRACOES, a), join(dir, a));
      await aplicarMigracoes(alvo, dir);
      const u = await alvo.query<{ id: number }>(
        "INSERT INTO usuario (email, nome, senha_hash) VALUES ('a@teste.dev', 'A', 'h') RETURNING id",
      );
      const usuario = u.rows[0]?.id;
      await alvo.query('INSERT INTO parametro_usuario (usuario_id, tolerancia_dias) VALUES ($1, 7)', [
        usuario,
      ]);
      const c = await alvo.query<{ id: number }>(
        "INSERT INTO categoria (usuario_id, nome) VALUES ($1, 'Mercado') RETURNING id",
        [usuario],
      );
      const retrato = async () => ({
        parametros: (await alvo.query('SELECT * FROM parametro_usuario')).rows,
        categorias: (await alvo.query('SELECT * FROM categoria')).rows,
      });
      const antes = await retrato();

      const arquivo = todas.find((f) => f.startsWith('015_'));
      expect(arquivo, 'falta a migração 015').toBeDefined();
      await copyFile(join(MIGRACOES, arquivo as string), join(dir, arquivo as string));
      await aplicarMigracoes(alvo, dir);

      const [p] = (await alvo.query('SELECT * FROM parametro_usuario')).rows;
      expect(p).toEqual({ ...antes.parametros[0], teto_por_categoria: false });
      expect((await retrato()).categorias).toEqual(antes.categorias);
      const gravar = (competencia: string, valor: string | null) =>
        alvo.query(
          'INSERT INTO meta_categoria (usuario_id, categoria_id, competencia, valor_teto) VALUES ($1, $2, $3, $4)',
          [usuario, c.rows[0]?.id, competencia, valor],
        );
      await gravar('2026-12-01', '800.00');
      await gravar('2027-01-01', null);
      await expect(gravar('2027-02-01', '0')).rejects.toThrow('ck_meta_categoria_valor');
      await expect(gravar('2027-02-02', '1')).rejects.toThrow('ck_meta_categoria_competencia');
      await expect(gravar('2026-12-01', '1')).rejects.toThrow('uq_meta_categoria');

      const cabecalho = await readFile(join(MIGRACOES, arquivo as string), 'utf8');
      const volta = [...cabecalho.matchAll(/^--\s+((?:ALTER|DROP|DELETE) [^;]*;)$/gm)]
        .map((m) => m[1])
        .join('\n');
      await alvo.query(volta);
      expect(await retrato()).toEqual(antes);
      const tabela = await alvo.query("SELECT to_regclass('meta_categoria') AS t");
      expect(tabela.rows).toEqual([{ t: null }]);
      // Desfeita, a migração pode ser aplicada de novo.
      await aplicarMigracoes(alvo, dir);
      expect((await alvo.query('SELECT 1 FROM meta_categoria')).rowCount).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
      await alvo.end();
      await pool.query(`DROP DATABASE IF EXISTS ${nome}`);
    }
  });
});
