import { describe, expect, test } from 'bun:test';
import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aplicarMigracoes } from '../../../src/infra/postgres/migrador';
import { criarPool } from '../../../src/infra/postgres/pool';
import { obterBancoDeTeste } from '../../support/postgres';

const MIGRACOES = join(import.meta.dir, '../../../../../db/migrations');

describe('T2-O4 CA-P01: migração 011 sobre dados da 010 e caminho de volta', () => {
  test('T2-O4 CA-P01: usuários existentes ganham assinatura FUNDADOR sem perder dados; o caminho de volta do cabeçalho funciona', async () => {
    const { url, pool } = await obterBancoDeTeste();
    const nome = `migracao_${crypto.randomUUID().slice(0, 8).replace(/-/g, '')}`;
    await pool.query(`CREATE DATABASE ${nome}`);
    const alvo = criarPool(url.replace(/\/[^/]+$/, `/${nome}`), { max: 2 });
    const dir = await mkdtemp(join(tmpdir(), 'migracao-'));
    try {
      const todas = (await readdir(MIGRACOES)).filter((f) => f.endsWith('.sql')).sort();
      for (const a of todas.filter((f) => /^(00\d|010)_/.test(f))) {
        await copyFile(join(MIGRACOES, a), join(dir, a));
      }
      await aplicarMigracoes(alvo, dir);
      await alvo.query(
        `INSERT INTO usuario (email, nome, senha_hash) VALUES ('a@teste.dev', 'A', 'h'), ('b@teste.dev', 'B', 'h')`,
      );
      await copyFile(
        join(MIGRACOES, todas.find((f) => f.startsWith('011_')) as string),
        join(dir, todas.find((f) => f.startsWith('011_')) as string),
      );
      await aplicarMigracoes(alvo, dir);

      const ass = await alvo.query<{ n: number; planos: string }>(
        `SELECT count(*)::int AS n, string_agg(DISTINCT p.codigo, ',') AS planos
           FROM assinatura a JOIN plano p ON p.id = a.plano_id`,
      );
      expect(ass.rows[0]?.n).toBe(2);
      expect(ass.rows[0]?.planos).toBe('FUNDADOR');
      const planos = await alvo.query<{ codigo: string; padrao: boolean }>(
        'SELECT codigo, padrao FROM plano ORDER BY codigo',
      );
      expect(planos.rows.map((p) => p.codigo)).toEqual(['FUNDADOR', 'GRATUITO', 'PESSOAL']);
      expect(planos.rows.filter((p) => p.padrao).map((p) => p.codigo)).toEqual(['FUNDADOR']);
      expect((await alvo.query('SELECT 1 FROM usuario')).rowCount).toBe(2);
      const verif = await alvo.query(
        'SELECT count(*)::int AS n FROM usuario WHERE email_verificado_em IS NOT NULL',
      );
      expect(verif.rows[0]?.n).toBe(2);

      // uma assinatura por usuário (RN-PLA-01)
      await expect(
        alvo.query(
          `INSERT INTO assinatura (usuario_id, plano_id, status)
           SELECT usuario_id, plano_id, 'ATIVA' FROM assinatura LIMIT 1`,
        ),
      ).rejects.toThrow();

      // caminho de volta (cabeçalho da migração)
      await alvo.query('DROP TABLE envio_email; DROP TABLE assinatura; DROP TABLE plano;');
      await alvo.query(
        'DROP INDEX IF EXISTS ix_lanc_usuario_criado; DROP INDEX IF EXISTS ix_fatura_usuario_importada;',
      );
      expect((await alvo.query('SELECT 1 FROM usuario')).rowCount).toBe(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
      await alvo.end();
      await pool.query(`DROP DATABASE IF EXISTS ${nome}`);
    }
  });
});
