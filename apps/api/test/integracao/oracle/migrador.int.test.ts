import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { aplicarMigracoes } from '../../../src/infra/oracle/migrador';
import { obterOracleDeTeste } from '../../support/oracle';
import { criarUsuarioDeTeste } from '../../support/usuarios';

describe('migrador', () => {
  test('aplica 001..006 uma única vez', async () => {
    const { pool } = await obterOracleDeTeste();
    const cx = await pool.getConnection();
    try {
      const versoes = await cx.execute<{ VERSAO: number }>('SELECT versao FROM schema_version');
      expect(versoes.rows?.map((r) => r.VERSAO)).toEqual(expect.arrayContaining([1, 2, 3, 4, 5, 6]));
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
});
