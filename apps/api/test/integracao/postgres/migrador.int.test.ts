import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import type { Conexao } from '../../../src/infra/postgres/conexao';
import { aplicarMigracoes } from '../../../src/infra/postgres/migrador';
import { consultar, executar, inserir, obterBancoDeTeste } from '../../support/postgres';
import { criarUsuarioDeTeste } from '../../support/usuarios';

const MIGRACOES = join(import.meta.dir, '../../../../../db/migrations');

/** Roda `fn` numa transação sempre desfeita: o teste não deixa dados. */
async function descartando(fn: (cx: Conexao) => Promise<void>): Promise<void> {
  const { pool } = await obterBancoDeTeste();
  const cx = await pool.connect();
  try {
    await cx.query('BEGIN');
    await fn(cx);
  } finally {
    await cx.query('ROLLBACK');
    cx.release();
  }
}

/** A violação aborta a transação no PostgreSQL; o SAVEPOINT devolve a conexão ao estado anterior. */
async function recusa(cx: Conexao, sqlstate: string, fn: () => Promise<unknown>): Promise<void> {
  await cx.query('SAVEPOINT recusa');
  await expect(fn()).rejects.toMatchObject({ code: sqlstate });
  await cx.query('ROLLBACK TO SAVEPOINT recusa');
}

describe('migrador', () => {
  test('aplica a base uma única vez', async () => {
    const { pool } = await obterBancoDeTeste();
    const versoes = await consultar<{ VERSAO: number }>(pool, 'SELECT versao FROM schema_version');
    expect(versoes.map((r) => r.VERSAO)).toEqual(expect.arrayContaining([1]));
    expect(await aplicarMigracoes(pool, MIGRACOES)).toEqual({ aplicadas: [] });
  });

  test('duas migrações ao mesmo tempo não se atropelam (advisory lock)', async () => {
    const { pool } = await obterBancoDeTeste();
    const resultados = await Promise.all([
      aplicarMigracoes(pool, MIGRACOES),
      aplicarMigracoes(pool, MIGRACOES),
    ]);
    expect(resultados).toEqual([{ aplicadas: [] }, { aplicadas: [] }]);
  });

  test('fatura_item exige usuario_id e guarda 300 caracteres acentuados (RF-FAT-01, RNF-21)', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    await descartando(async (cx) => {
      const meioId = await inserir(
        cx,
        `INSERT INTO meio_pagamento (usuario_id, nome, tipo, dia_fechamento, dia_vencimento, emissor)
         VALUES (:u, 'Cartao 006', 'CREDITO', 10, 17, 'C6')`,
        { u: u.id },
      );
      const faturaId = await inserir(
        cx,
        `INSERT INTO fatura (usuario_id, meio_pagamento_id, competencia, total_fatura, metodo_extracao,
           hash_arquivo)
         VALUES (:u, :m, DATE '2026-01-01', 10, 'PARSER', :h)`,
        { u: u.id, m: meioId, h: 'a'.repeat(64) },
      );
      await executar(
        cx,
        `INSERT INTO fatura_item (usuario_id, fatura_id, ordem, data_item, descricao_original,
           descricao_normalizada, valor)
         VALUES (:u, :f, 1, DATE '2026-01-02', :d, :d, 10)`,
        { u: u.id, f: faturaId, d: 'ç'.repeat(300) },
      );
      await recusa(cx, '23502', () =>
        executar(
          cx,
          `INSERT INTO fatura_item (fatura_id, ordem, data_item, descricao_original, descricao_normalizada,
             valor)
           VALUES (:f, 2, DATE '2026-01-02', 'x', 'x', 10)`,
          { f: faturaId },
        ),
      );
    });
  });

  test('meta_mensal aceita valor OU percentual inteiro, ou nenhum (RF-RES-02)', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    await descartando(async (cx) => {
      const meta = (mes: string, valor: string, pct: string) =>
        executar(
          cx,
          `INSERT INTO meta_mensal (usuario_id, competencia, valor_meta, pct_receita)
           VALUES (:u, DATE '${mes}', ${valor}, ${pct})`,
          { u: u.id },
        );
      await recusa(cx, '23514', () => meta('2026-01-01', '100', '10'));
      await recusa(cx, '23514', () => meta('2026-02-01', 'NULL', '12.5'));
      await meta('2026-03-01', 'NULL', 'NULL');
      await meta('2026-04-01', 'NULL', '20');
      await meta('2026-05-01', '300', 'NULL');
    });
  });

  test("texto vazio em coluna obrigatória é recusado ('' não é NULL no PostgreSQL)", async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    await descartando(async (cx) => {
      await recusa(cx, '23514', () =>
        executar(cx, `INSERT INTO categoria (usuario_id, nome) VALUES (:u, '')`, { u: u.id }),
      );
    });
  });

  test('excluir quem criou convites deixa criado_por nulo (RF-USR-07, RN-USR-09)', async () => {
    const { pool } = await obterBancoDeTeste();
    const admin = await criarUsuarioDeTeste(pool);
    await descartando(async (cx) => {
      const email = `c-${admin.id}@teste.dev`;
      await executar(
        cx,
        `INSERT INTO convite (email, papel, token_hash, expira_em, criado_por)
         VALUES (:e, 'USER', :h, now() + interval '1 day', :u)`,
        { e: email, h: `h${admin.id}`.padEnd(64, '0'), u: admin.id },
      );
      await executar(cx, 'DELETE FROM usuario WHERE id = :u', { u: admin.id });
      const linhas = await consultar<{ CRIADO_POR: number | null }>(
        cx,
        'SELECT criado_por FROM convite WHERE email = :e',
        { e: email },
      );
      expect(linhas).toHaveLength(1);
      expect(linhas[0]?.CRIADO_POR).toBeNull();
    });
  });
});
