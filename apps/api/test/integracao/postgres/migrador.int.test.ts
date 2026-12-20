import { describe, expect, test } from 'bun:test';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Conexao } from '../../../src/infra/postgres/conexao';
import { aplicarMigracoes } from '../../../src/infra/postgres/migrador';
import { cadastrosBasicos, inserirLancamentoDireto } from '../../support/lancamentos';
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

  test('CA-05: código anterior sobe sobre schema mais novo (migrações aplicadas que a imagem não conhece)', async () => {
    const { pool } = await obterBancoDeTeste();
    // A imagem anterior só traz a 001; o banco já tem as seguintes. Não pode falhar nem reaplicar nada.
    const dir = await mkdtemp(join(tmpdir(), 'migracoes-'));
    try {
      await copyFile(join(MIGRACOES, '001_schema.sql'), join(dir, '001_schema.sql'));
      expect(await aplicarMigracoes(pool, dir)).toEqual({ aplicadas: [] });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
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

  test('CA-17: token_api exige nome, escopo e hash único, e some com a conta do dono', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    await descartando(async (cx) => {
      const token = (nome: string, hash: string, escopos = "ARRAY['lancamentos:criar']") =>
        executar(
          cx,
          `INSERT INTO token_api (usuario_id, nome, prefixo, token_hash, escopos, expira_em)
           VALUES (:u, :n, 'ext_abcd', :h, ${escopos}::varchar[], now() + interval '30 days')`,
          { u: u.id, n: nome, h: hash },
        );
      await token('agente', 'a'.repeat(64));
      await recusa(cx, '23505', () => token('outro', 'a'.repeat(64)));
      await recusa(cx, '23514', () => token('', 'b'.repeat(64)));
      await recusa(cx, '23514', () => token('sem escopo', 'c'.repeat(64), 'ARRAY[]'));
      await executar(cx, 'DELETE FROM usuario WHERE id = :u', { u: u.id });
      const restantes = await consultar<{ N: number }>(
        cx,
        'SELECT count(*)::int AS n FROM token_api WHERE usuario_id = :u',
        { u: u.id },
      );
      expect(restantes[0]?.N).toBe(0);
    });
  });

  test('lancamento.origem assume APP e só aceita APP ou AGENTE (CA-05, CA-14)', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    const c = await cadastrosBasicos(pool, u.id);
    const id = await inserirLancamentoDireto(pool, u.id, {
      meioId: c.contaPropriaId,
      responsavelId: c.titularId,
    });
    const [linha] = await consultar<{ ORIGEM: string }>(
      pool,
      'SELECT origem FROM lancamento WHERE id = :id',
      { id },
    );
    expect(linha?.ORIGEM).toBe('APP');
    await descartando(async (cx) => {
      await recusa(cx, '23514', () =>
        executar(cx, `UPDATE lancamento SET origem = 'ROBO' WHERE id = :id`, { id }),
      );
      await executar(cx, `UPDATE lancamento SET origem = 'AGENTE' WHERE id = :id`, { id });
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
  test('T2-O1 CA-04: 007 é aditiva (usuário existente fica com tokens_validos_apos nulo) e tem caminho de volta', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    const [antes] = await consultar<{ TOKENS_VALIDOS_APOS: Date | null }>(
      pool,
      'SELECT tokens_validos_apos FROM usuario WHERE id = :u',
      { u: u.id },
    );
    expect(antes?.TOKENS_VALIDOS_APOS).toBeNull();
    await descartando(async (cx) => {
      // Caminho de volta documentado no cabeçalho da 007.
      await executar(cx, 'DROP INDEX ix_auditoria_alvo');
      await executar(cx, 'DROP INDEX ix_auditoria_criado_em_id');
      await executar(cx, 'ALTER TABLE usuario DROP COLUMN tokens_validos_apos');
      const [l] = await consultar<{ ID: number }>(cx, 'SELECT id FROM usuario WHERE id = :u', { u: u.id });
      expect(l?.ID).toBe(u.id);
    });
  });

  test('T2-O1 CA-08: auditoria por alvo e por data recente usa os índices novos (M-10)', async () => {
    const { pool } = await obterBancoDeTeste();
    await descartando(async (cx) => {
      await cx.query('SET LOCAL enable_seqscan = off');
      const plano = async (sql: string) =>
        (await cx.query<{ 'QUERY PLAN': string }>(`EXPLAIN ${sql}`)).rows
          .map((r) => r['QUERY PLAN'])
          .join('\n');
      expect(await plano('SELECT id FROM auditoria WHERE alvo_id = 1')).toContain('ix_auditoria_alvo');
      expect(await plano('SELECT id FROM auditoria ORDER BY criado_em DESC, id DESC LIMIT 20')).toContain(
        'ix_auditoria_criado_em_id',
      );
    });
    expect(pool).toBeDefined();
  });
});
