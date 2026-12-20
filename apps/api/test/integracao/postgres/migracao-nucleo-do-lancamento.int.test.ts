import { describe, expect, test } from 'bun:test';
import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { aplicarMigracoes } from '../../../src/infra/postgres/migrador';
import { criarPool } from '../../../src/infra/postgres/pool';
import { obterBancoDeTeste } from '../../support/postgres';

const MIGRACOES = join(import.meta.dir, '../../../../../db/migrations');

/** Banco novo na versão 007, com um usuário, meio, responsável e categoria. */
async function bancoNaVersao007(
  fn: (alvo: Pool, ids: { u: number; m: number; r: number; c: number }, dir: string) => Promise<void>,
) {
  const { url, pool } = await obterBancoDeTeste();
  const nome = `migracao_${crypto.randomUUID().slice(0, 8).replace(/-/g, '')}`;
  await pool.query(`CREATE DATABASE ${nome}`);
  const alvo = criarPool(url.replace(/\/[^/]+$/, `/${nome}`), { max: 2 });
  const dir = await mkdtemp(join(tmpdir(), 'migracao-'));
  try {
    for (const a of (await readdir(MIGRACOES)).filter((f) => /^00[1-7]_/.test(f))) {
      await copyFile(join(MIGRACOES, a), join(dir, a));
    }
    await aplicarMigracoes(alvo, dir);
    const id = async (sql: string, p: unknown[] = []) =>
      (await alvo.query<{ id: number }>(sql, p)).rows[0]?.id as number;
    const u = await id(
      `INSERT INTO usuario (email, nome, senha_hash) VALUES ('mig@teste.dev', 'Mig', 'h') RETURNING id`,
    );
    const m = await id(
      `INSERT INTO meio_pagamento (usuario_id, nome, tipo) VALUES ($1, 'Conta', 'PIX') RETURNING id`,
      [u],
    );
    const r = await id(
      `INSERT INTO responsavel (usuario_id, nome, titular) VALUES ($1, 'Eu', true) RETURNING id`,
      [u],
    );
    const c = await id(`INSERT INTO categoria (usuario_id, nome) VALUES ($1, 'Mercado') RETURNING id`, [u]);
    await fn(alvo, { u, m, r, c }, dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
    await alvo.end();
    await pool.query(`DROP DATABASE IF EXISTS ${nome}`);
  }
}

const inserirLancamento = (
  alvo: Pool,
  i: { u: number; m: number; r: number; c: number },
  tipo: string,
  extra = '',
) =>
  alvo.query(
    `INSERT INTO lancamento (usuario_id, tipo, data_lancamento, competencia, estabelecimento, estabelecimento_normalizado,
       valor, meio_pagamento_id, responsavel_id, categoria_id ${extra ? `, ${extra.split('=')[0]}` : ''})
     VALUES ($1, $2, '2026-12-05', '2026-12-01', 'X', 'x', 10.00, $3, $4, $5 ${extra ? `, ${extra.split('=')[1]}` : ''})`,
    [i.u, tipo, i.m, i.r, i.c],
  );

describe('T2-O3 CA-D12, F7 CA-16 e #8 CA-E13: migrações 008 a 010 sobre dados da versão anterior', () => {
  test('T2-O3 F7 CA-16 e #10 CA-D12: aporte antigo com meio e categoria fica intacto; tabelas novas entram vazias', async () => {
    await bancoNaVersao007(async (alvo, ids, dir) => {
      await inserirLancamento(alvo, ids, 'APORTE_RESERVA');
      await inserirLancamento(alvo, ids, 'DESPESA');
      const antes = (
        await alvo.query(
          'SELECT id, tipo, valor, meio_pagamento_id, categoria_id FROM lancamento ORDER BY id',
        )
      ).rows;
      for (const a of (await readdir(MIGRACOES)).filter((f) => /^0(0[89]|1\d)_/.test(f))) {
        await copyFile(join(MIGRACOES, a), join(dir, a));
      }
      const r = await aplicarMigracoes(alvo, dir);
      expect(r.aplicadas).toEqual([8, 9, 10]);
      const depois = (
        await alvo.query(
          'SELECT id, tipo, valor, meio_pagamento_id, categoria_id FROM lancamento ORDER BY id',
        )
      ).rows;
      expect(depois).toEqual(antes);
      for (const t of ['lancamento_divisao', 'etiqueta', 'lancamento_etiqueta']) {
        expect((await alvo.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${t}`)).rows[0]?.n).toBe(0);
      }
      // A visão devolve o lançamento inteiro quando não há divisão (a versão anterior lê tudo).
      expect(
        (await alvo.query<{ n: number }>('SELECT count(*)::int AS n FROM lancamento_parte')).rows[0]?.n,
      ).toBe(2);
      // Caminho de volta documentado: remover o que a 010 e a 009 criaram não toca nos lançamentos.
      await alvo.query(
        'DROP TABLE lancamento_etiqueta; DROP TABLE etiqueta; DROP VIEW lancamento_parte; DROP TABLE lancamento_divisao',
      );
      expect((await alvo.query<{ n: number }>('SELECT count(*)::int AS n FROM lancamento')).rows[0]?.n).toBe(
        2,
      );
    });
  });

  test('T2-O3 F7 CA-16: a 008 falha com mensagem clara se há conferido que não é despesa nem estorno', async () => {
    await bancoNaVersao007(async (alvo, ids, dir) => {
      await inserirLancamento(alvo, ids, 'RECEITA', 'conferido=true');
      await copyFile(
        join(MIGRACOES, '008_lancamento_por_tipo.sql'),
        join(dir, '008_lancamento_por_tipo.sql'),
      );
      await expect(aplicarMigracoes(alvo, dir)).rejects.toThrow(/008: 1 lançamento\(s\) conferido\(s\)/);
    });
  });

  test('T2-O3 #8 CA-E13: o banco recusa vínculo entre usuários diferentes e a exclusão da etiqueta só remove vínculos', async () => {
    await bancoNaVersao007(async (alvo, ids, dir) => {
      for (const a of (await readdir(MIGRACOES)).filter((f) => /^0(0[89]|1\d)_/.test(f))) {
        await copyFile(join(MIGRACOES, a), join(dir, a));
      }
      await aplicarMigracoes(alvo, dir);
      await inserirLancamento(alvo, ids, 'DESPESA');
      const lanc = (await alvo.query<{ id: number }>('SELECT id FROM lancamento')).rows[0]?.id as number;
      const outro = (
        await alvo.query<{ id: number }>(
          `INSERT INTO usuario (email, nome, senha_hash) VALUES ('o@teste.dev', 'O', 'h') RETURNING id`,
        )
      ).rows[0]?.id as number;
      const etq = (
        await alvo.query<{ id: number }>(
          `INSERT INTO etiqueta (usuario_id, nome, nome_normalizado) VALUES ($1, 'E', 'e') RETURNING id`,
          [outro],
        )
      ).rows[0]?.id as number;
      await expect(
        alvo.query(
          'INSERT INTO lancamento_etiqueta (usuario_id, lancamento_id, etiqueta_id) VALUES ($1, $2, $3)',
          [ids.u, lanc, etq],
        ),
      ).rejects.toThrow(/fk_letq_etiqueta/);
      const minha = (
        await alvo.query<{ id: number }>(
          `INSERT INTO etiqueta (usuario_id, nome, nome_normalizado) VALUES ($1, 'M', 'm') RETURNING id`,
          [ids.u],
        )
      ).rows[0]?.id as number;
      await alvo.query(
        'INSERT INTO lancamento_etiqueta (usuario_id, lancamento_id, etiqueta_id) VALUES ($1, $2, $3)',
        [ids.u, lanc, minha],
      );
      await alvo.query('DELETE FROM etiqueta WHERE id = $1', [minha]);
      expect((await alvo.query<{ n: number }>('SELECT count(*)::int AS n FROM lancamento')).rows[0]?.n).toBe(
        1,
      );
      expect(
        (await alvo.query<{ n: number }>('SELECT count(*)::int AS n FROM lancamento_etiqueta')).rows[0]?.n,
      ).toBe(0);
    });
  });
});
