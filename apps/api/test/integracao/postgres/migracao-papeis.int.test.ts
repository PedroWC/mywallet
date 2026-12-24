import { describe, expect, test } from 'bun:test';
import { copyFile, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aplicarMigracoes } from '../../../src/infra/postgres/migrador';
import { criarPool } from '../../../src/infra/postgres/pool';
import { obterBancoDeTeste } from '../../support/postgres';

const MIGRACOES = join(import.meta.dir, '../../../../../db/migrations');

describe('T2-O8: migração 017 sobre dados da versão anterior e caminho de volta', () => {
  test('T2-O8 CA-P09: aceita os quatro papéis, e o caminho de volta rebaixa sem perder conta nem convite', async () => {
    const { url, pool } = await obterBancoDeTeste();
    const nome = `migracao_${crypto.randomUUID().slice(0, 8)}`;
    await pool.query(`CREATE DATABASE ${nome}`);
    const alvo = criarPool(url.replace(/\/[^/]+$/, `/${nome}`), { max: 2 });
    const dir = await mkdtemp(join(tmpdir(), 'migracao-'));
    const usuario = (email: string, papel: string) =>
      alvo.query("INSERT INTO usuario (email, nome, senha_hash, papel) VALUES ($1, 'N', 'h', $2)", [
        email,
        papel,
      ]);
    const convite = (email: string, papel: string) =>
      alvo.query('INSERT INTO convite (email, papel, token_hash, expira_em) VALUES ($1, $2, $3, now())', [
        email,
        papel,
        email.padEnd(64, '0'),
      ]);
    const papeis = async (tabela: 'usuario' | 'convite') =>
      (
        await alvo.query<{ email: string; papel: string }>(`SELECT email, papel FROM ${tabela} ORDER BY id`)
      ).rows.map((l) => `${l.email}:${l.papel}`);
    try {
      const todas = (await readdir(MIGRACOES)).filter((f) => f.endsWith('.sql')).sort();
      for (const a of todas.filter((f) => f < '017')) await copyFile(join(MIGRACOES, a), join(dir, a));
      await aplicarMigracoes(alvo, dir);
      await usuario('a@t', 'ADMIN');
      await usuario('u@t', 'USER');
      await convite('c@t', 'USER');
      await expect(usuario('s@t', 'SUPORTE')).rejects.toThrow('ck_usuario_papel');

      const arquivo = todas.find((f) => f.startsWith('017_')) as string;
      await copyFile(join(MIGRACOES, arquivo), join(dir, arquivo));
      expect((await aplicarMigracoes(alvo, dir)).aplicadas).toEqual([17]);
      expect(await papeis('usuario')).toEqual(['a@t:ADMIN', 'u@t:USER']);
      expect(await papeis('convite')).toEqual(['c@t:USER']);

      await usuario('s@t', 'SUPORTE');
      await usuario('f@t', 'FINANCEIRO');
      await convite('cs@t', 'SUPORTE');
      await convite('cf@t', 'FINANCEIRO');
      await expect(usuario('x@t', 'GERENTE')).rejects.toThrow('ck_usuario_papel');
      await expect(convite('x@t', 'GERENTE')).rejects.toThrow('ck_convite_papel');

      const cabecalho = (await readFile(join(MIGRACOES, arquivo), 'utf8')).split(/^ALTER/m)[0] as string;
      const volta = [...cabecalho.matchAll(/^--\s+((?:UPDATE|ALTER|DELETE)[^;]*;)$/gm)].map((m) => m[1]);
      expect(volta).toHaveLength(5);
      await alvo.query(volta.join('\n'));

      expect(await papeis('usuario')).toEqual(['a@t:ADMIN', 'u@t:USER', 's@t:USER', 'f@t:USER']);
      expect(await papeis('convite')).toEqual(['c@t:USER', 'cs@t:USER', 'cf@t:USER']);
      await expect(usuario('y@t', 'SUPORTE')).rejects.toThrow('ck_usuario_papel');
      await expect(convite('y@t', 'FINANCEIRO')).rejects.toThrow('ck_convite_papel');
      expect((await alvo.query('SELECT 1 FROM schema_version WHERE versao = 17')).rows).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
      await alvo.end();
      await pool.query(`DROP DATABASE IF EXISTS ${nome}`);
    }
  });
});
