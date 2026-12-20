import { describe, expect, test } from 'bun:test';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aplicarMigracoes } from '../../../src/infra/postgres/migrador';
import { criarPool } from '../../../src/infra/postgres/pool';
import { obterBancoDeTeste } from '../../support/postgres';

const MIGRACOES = join(import.meta.dir, '../../../../../db/migrations');

describe('T2-O1 CA-04 (Q1): toda migração nova entra sobre um banco com dados da versão anterior', () => {
  test('aplica 001, grava dados, aplica as seguintes: os dados continuam e o schema_version chega à última', async () => {
    const { url, pool } = await obterBancoDeTeste();
    const nome = `migracao_${crypto.randomUUID().slice(0, 8).replace(/-/g, '')}`;
    await pool.query(`CREATE DATABASE ${nome}`);
    const alvo = criarPool(url.replace(/\/[^/]+$/, `/${nome}`), { max: 2 });
    const dir = await mkdtemp(join(tmpdir(), 'migracao-'));
    try {
      await copyFile(join(MIGRACOES, '001_schema.sql'), join(dir, '001_schema.sql'));
      expect((await aplicarMigracoes(alvo, dir)).aplicadas).toEqual([1]);

      // Dados "da versão anterior": como a 001 os gravaria.
      const u = await alvo.query<{ id: number }>(
        `INSERT INTO usuario (email, nome, senha_hash) VALUES ('antigo@teste.dev', 'Antigo', 'hash') RETURNING id`,
      );
      const id = u.rows[0]?.id as number;
      await alvo.query('INSERT INTO parametro_usuario (usuario_id) VALUES ($1)', [id]);
      await alvo.query(`INSERT INTO categoria (usuario_id, nome) VALUES ($1, 'Mercado')`, [id]);
      await alvo.query(`INSERT INTO auditoria (alvo_id, acao) VALUES ($1, 'AUTH_LOGIN_OK')`, [id]);

      // As migrações seguintes (todas) entram sobre esses dados, no mesmo executor da produção.
      const restantes = await aplicarMigracoes(alvo, MIGRACOES);
      expect(restantes.aplicadas[0]).toBe(2);
      expect(restantes.aplicadas.length).toBeGreaterThanOrEqual(6);

      const contagens = await alvo.query<{ tabela: string; n: number }>(
        `SELECT 'usuario' AS tabela, count(*)::int AS n FROM usuario
         UNION ALL SELECT 'parametro_usuario', count(*)::int FROM parametro_usuario
         UNION ALL SELECT 'categoria', count(*)::int FROM categoria
         UNION ALL SELECT 'auditoria', count(*)::int FROM auditoria`,
      );
      expect(Object.fromEntries(contagens.rows.map((r) => [r.tabela, r.n]))).toEqual({
        usuario: 1,
        parametro_usuario: 1,
        categoria: 1,
        auditoria: 1,
      });
      const antigo = await alvo.query<{ email: string; tokens_validos_apos: Date | null }>(
        'SELECT email, tokens_validos_apos FROM usuario WHERE id = $1',
        [id],
      );
      expect(antigo.rows[0]).toEqual({ email: 'antigo@teste.dev', tokens_validos_apos: null });

      const versoes = await alvo.query<{ versao: number }>(
        'SELECT max(versao)::int AS versao FROM schema_version',
      );
      expect(versoes.rows[0]?.versao).toBe(restantes.aplicadas.at(-1));
    } finally {
      await rm(dir, { recursive: true, force: true });
      await alvo.end();
      await pool.query(`DROP DATABASE IF EXISTS ${nome}`);
    }
  });
});
