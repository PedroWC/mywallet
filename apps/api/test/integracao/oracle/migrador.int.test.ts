import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { aplicarMigracoes } from '../../../src/infra/oracle/migrador';
import { obterOracleDeTeste } from '../../support/oracle';
import { criarUsuarioDeTeste } from '../../support/usuarios';

describe('migrador', () => {
  test('aplica 001..007 uma única vez', async () => {
    const { pool } = await obterOracleDeTeste();
    const cx = await pool.getConnection();
    try {
      const versoes = await cx.execute<{ VERSAO: number }>('SELECT versao FROM schema_version');
      expect(versoes.rows?.map((r) => r.VERSAO)).toEqual(expect.arrayContaining([1, 2, 3, 4, 5, 6, 7]));
      const t = await cx.execute<{ N: number }>(
        "SELECT COUNT(*) AS n FROM user_tables WHERE table_name = 'LANCAMENTO'",
      );
      expect(t.rows?.[0]?.N).toBe(1);
    } finally {
      await cx.close();
    }
    const dir = join(import.meta.dir, '../../../../../db/migrations');
    expect(await aplicarMigracoes(pool, dir)).toEqual({ aplicadas: [] });
  });

  test('006: fatura_item exige usuario_id e guarda 300 caracteres acentuados (RF-FAT-01, RNF-21)', async () => {
    const { pool } = await obterOracleDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    const cx = await pool.getConnection();
    try {
      await cx.execute(
        `INSERT INTO meio_pagamento (usuario_id, nome, tipo, dia_fechamento, dia_vencimento, emissor) VALUES (:u, 'Cartao 006', 'CREDITO', 10, 17, 'C6')`,
        { u: u.id },
      );
      const m = await cx.execute<{ ID: number }>('SELECT id FROM meio_pagamento WHERE usuario_id = :u', {
        u: u.id,
      });
      const meioId = m.rows?.[0]?.ID;
      await cx.execute(
        `INSERT INTO fatura (usuario_id, meio_pagamento_id, competencia, total_fatura, metodo_extracao, hash_arquivo)
         VALUES (:u, :m, DATE '2026-01-01', 10, 'PARSER', :h)`,
        { u: u.id, m: meioId, h: 'a'.repeat(64) },
      );
      const f = await cx.execute<{ ID: number }>('SELECT id FROM fatura WHERE usuario_id = :u', { u: u.id });
      const faturaId = f.rows?.[0]?.ID;
      const longo = 'ç'.repeat(300);
      await cx.execute(
        `INSERT INTO fatura_item (usuario_id, fatura_id, ordem, data_item, descricao_original, descricao_normalizada, valor)
         VALUES (:u, :f, 1, DATE '2026-01-02', :d, :d, 10)`,
        { u: u.id, f: faturaId, d: longo },
      );
      await expect(
        cx.execute(
          `INSERT INTO fatura_item (fatura_id, ordem, data_item, descricao_original, descricao_normalizada, valor)
           VALUES (:f, 2, DATE '2026-01-02', 'x', 'x', 10)`,
          { f: faturaId },
        ),
      ).rejects.toThrow(/ORA-01400/);
    } finally {
      await cx.rollback();
      await cx.close();
    }
  });

  test('007: meta_mensal aceita valor OU percentual inteiro, ou nenhum (RF-RES-02)', async () => {
    const { pool } = await obterOracleDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    const cx = await pool.getConnection();
    const inserir = (mes: string, valor: string, pct: string) =>
      cx.execute(
        `INSERT INTO meta_mensal (usuario_id, competencia, valor_meta, pct_receita)
         VALUES (:u, DATE '${mes}', ${valor}, ${pct})`,
        { u: u.id },
      );
    try {
      await expect(inserir('2026-01-01', '100', '10')).rejects.toThrow(/ORA-02290/);
      await expect(inserir('2026-02-01', 'NULL', '12.5')).rejects.toThrow(/ORA-02290/);
      await inserir('2026-03-01', 'NULL', 'NULL');
      await inserir('2026-04-01', 'NULL', '20');
      await inserir('2026-05-01', '300', 'NULL');
    } finally {
      await cx.rollback();
      await cx.close();
    }
  });

  test('007: excluir quem criou convites deixa criado_por nulo (RF-USR-07, RN-USR-09)', async () => {
    const { pool } = await obterOracleDeTeste();
    const admin = await criarUsuarioDeTeste(pool);
    const cx = await pool.getConnection();
    try {
      await cx.execute(
        `INSERT INTO convite (email, papel, token_hash, expira_em, criado_por)
         VALUES (:e, 'USER', :h, SYSTIMESTAMP + INTERVAL '1' DAY, :u)`,
        { e: `c-${admin.id}@teste.dev`, h: `h${admin.id}`.padEnd(64, '0'), u: admin.id },
      );
      await cx.execute('DELETE FROM usuario WHERE id = :u', { u: admin.id });
      const r = await cx.execute<{ CRIADO_POR: number | null }>(
        'SELECT criado_por FROM convite WHERE email = :e',
        { e: `c-${admin.id}@teste.dev` },
      );
      expect(r.rows).toHaveLength(1);
      expect(r.rows?.[0]?.CRIADO_POR).toBeNull();
    } finally {
      await cx.rollback();
      await cx.close();
    }
  });
});
