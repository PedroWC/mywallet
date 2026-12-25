import { describe, expect, test } from 'bun:test';
import { copyFile, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aplicarMigracoes } from '../../../src/infra/postgres/migrador';
import { criarPool } from '../../../src/infra/postgres/pool';
import { obterBancoDeTeste } from '../../support/postgres';

const MIGRACOES = join(import.meta.dir, '../../../../../db/migrations');

describe('C-01: migração 014 sobre dados da 013 e caminho de volta', () => {
  test('C-01 CA-11: aplicar e desfazer não muda nenhuma linha; a volta remove a tabela e o registro', async () => {
    const { url, pool } = await obterBancoDeTeste();
    const nome = `migracao_${crypto.randomUUID().slice(0, 8)}`;
    await pool.query(`CREATE DATABASE ${nome}`);
    const alvo = criarPool(url.replace(/\/[^/]+$/, `/${nome}`), { max: 2 });
    const dir = await mkdtemp(join(tmpdir(), 'migracao-'));
    try {
      const todas = (await readdir(MIGRACOES)).filter((f) => f.endsWith('.sql')).sort();
      for (const a of todas.filter((f) => f < '014')) await copyFile(join(MIGRACOES, a), join(dir, a));
      await aplicarMigracoes(alvo, dir);
      await alvo.query("INSERT INTO usuario (email, nome, senha_hash) VALUES ('a@teste.dev', 'A', 'h')");
      await alvo.query("INSERT INTO responsavel (usuario_id, nome) SELECT id, 'Eu' FROM usuario");
      await alvo.query(
        "INSERT INTO meio_pagamento (usuario_id, nome, tipo) SELECT id, 'Pix', 'PIX' FROM usuario",
      );
      await alvo.query(`INSERT INTO lancamento (usuario_id, tipo, data_lancamento, competencia, estabelecimento,
          estabelecimento_normalizado, valor, meio_pagamento_id, responsavel_id)
        SELECT u.id, 'DESPESA', '2026-12-05', '2026-12-01', 'Loja', 'loja', 12.34, m.id, r.id
          FROM usuario u JOIN meio_pagamento m ON m.usuario_id = u.id JOIN responsavel r ON r.usuario_id = u.id`);
      const retrato = async () => ({
        usuarios: (await alvo.query('SELECT to_jsonb(u) AS l FROM usuario u ORDER BY id')).rows,
        lancamentos: (await alvo.query('SELECT to_jsonb(l) AS l FROM lancamento l ORDER BY id')).rows,
      });
      const antes = await retrato();
      expect(antes.lancamentos).toHaveLength(1);

      const arquivo = todas.find((f) => f.startsWith('014_'));
      expect(arquivo, 'migração 014').toBeDefined();
      await copyFile(join(MIGRACOES, arquivo as string), join(dir, arquivo as string));
      await aplicarMigracoes(alvo, dir);
      const existe = async () =>
        (await alvo.query<{ t: string | null }>("SELECT to_regclass('lancamento_excluido')::text AS t"))
          .rows[0]?.t;
      expect(await existe()).toBe('lancamento_excluido');
      expect(await retrato()).toEqual(antes);
      await alvo.query(
        "INSERT INTO lancamento_excluido (usuario_id, lancamento_id, dados, excluido_em) SELECT id, 1, '{}', now() FROM usuario",
      );

      const cabecalho = (await readFile(join(MIGRACOES, arquivo as string), 'utf8')).split(
        'CREATE TABLE',
      )[0] as string;
      const volta = [...cabecalho.matchAll(/^--\s+((?:DROP|DELETE)[^;]*;)$/gm)].map((m) => m[1]).join('\n');
      await alvo.query(volta);
      expect(await existe()).toBeNull();
      expect(await retrato()).toEqual(antes);
      expect((await alvo.query('SELECT max(versao) AS v FROM schema_version')).rows).toEqual([{ v: 13 }]);
    } finally {
      await rm(dir, { recursive: true, force: true });
      await alvo.end();
      await pool.query(`DROP DATABASE IF EXISTS ${nome}`);
    }
  });
});
