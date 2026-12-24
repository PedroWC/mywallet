import { describe, expect, test } from 'bun:test';
import { copyFile, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aplicarMigracoes } from '../../../src/infra/postgres/migrador';
import { criarPool } from '../../../src/infra/postgres/pool';
import { obterBancoDeTeste } from '../../support/postgres';

const MIGRACOES = join(import.meta.dir, '../../../../../db/migrations');

describe('RN-LEM: migração 016 sobre dados da versão anterior e caminho de volta', () => {
  test('LEM CA-16: aplicar e desfazer não perde nada; LEM CA-01: conta existente fica com os lembretes desligados', async () => {
    const { url, pool } = await obterBancoDeTeste();
    const nome = `migracao_${crypto.randomUUID().slice(0, 8)}`;
    await pool.query(`CREATE DATABASE ${nome}`);
    const alvo = criarPool(url.replace(/\/[^/]+$/, `/${nome}`), { max: 2 });
    const dir = await mkdtemp(join(tmpdir(), 'migracao-'));
    try {
      const todas = (await readdir(MIGRACOES)).filter((f) => f.endsWith('.sql')).sort();
      for (const a of todas.filter((f) => f < '016')) await copyFile(join(MIGRACOES, a), join(dir, a));
      await aplicarMigracoes(alvo, dir);
      const maxAntes = (await alvo.query('SELECT max(versao) AS v FROM schema_version')).rows;
      await alvo.query("INSERT INTO usuario (email, nome, senha_hash) VALUES ('a@teste.dev', 'A', 'h')");
      await alvo.query(
        "INSERT INTO parametro_usuario (usuario_id, fuso, tolerancia_dias) SELECT id, 'America/Noronha', 7 FROM usuario",
      );
      await alvo.query(`INSERT INTO meio_pagamento (usuario_id, nome, tipo, dia_fechamento, dia_vencimento)
        SELECT id, 'C6', 'CREDITO', 2, 10 FROM usuario`);
      const retrato = async () => ({
        usuarios: (await alvo.query('SELECT to_jsonb(u) AS l FROM usuario u ORDER BY id')).rows,
        meios: (await alvo.query('SELECT to_jsonb(m) AS l FROM meio_pagamento m ORDER BY id')).rows,
        parametros: (
          await alvo.query(
            "SELECT to_jsonb(p) - 'lembrar_faturas' - 'lembrar_fixos' AS l FROM parametro_usuario p ORDER BY usuario_id",
          )
        ).rows,
      });
      const antes = await retrato();
      expect(antes.parametros).toHaveLength(1);

      const arquivo = todas.find((f) => f.startsWith('016_'));
      expect(arquivo, 'migração 016').toBeDefined();
      await copyFile(join(MIGRACOES, arquivo as string), join(dir, arquivo as string));
      await aplicarMigracoes(alvo, dir);
      const existe = async () =>
        (await alvo.query<{ t: string | null }>("SELECT to_regclass('lembrete_enviado')::text AS t")).rows[0]
          ?.t;
      expect(await existe()).toBe('lembrete_enviado');
      expect(await retrato()).toEqual(antes);
      expect((await alvo.query('SELECT lembrar_faturas, lembrar_fixos FROM parametro_usuario')).rows).toEqual(
        [{ lembrar_faturas: false, lembrar_fixos: false }],
      );
      await alvo.query(
        "INSERT INTO lembrete_enviado (usuario_id, tipo, referencia_id, referente_a, criado_em) SELECT id, 'FATURA', 1, '2027-01-10', now() FROM usuario",
      );

      const cabecalho = (await readFile(join(MIGRACOES, arquivo as string), 'utf8')).split(
        'CREATE TABLE',
      )[0] as string;
      const volta = [...cabecalho.matchAll(/^--\s+((?:DROP|DELETE|ALTER)[^;]*;)$/gm)]
        .map((m) => m[1])
        .join('\n');
      await alvo.query(volta);
      expect(await existe()).toBeNull();
      expect(await retrato()).toEqual(antes);
      expect((await alvo.query('SELECT max(versao) AS v FROM schema_version')).rows).toEqual(maxAntes);
    } finally {
      await rm(dir, { recursive: true, force: true });
      await alvo.end();
      await pool.query(`DROP DATABASE IF EXISTS ${nome}`);
    }
  });
});
