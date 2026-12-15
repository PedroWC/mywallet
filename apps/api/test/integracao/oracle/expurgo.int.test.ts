import { describe, expect, test } from 'bun:test';
import { expurgarIdempotencia } from '../../../src/infra/oracle/expurgo';
import { consultar, obterOracleDeTeste } from '../../support/oracle';
import { criarUsuarioDeTeste } from '../../support/usuarios';

describe('expurgo da idempotencia', () => {
  test('remove linhas com mais de 30 dias de todas as contas e mantém as recentes', async () => {
    const { pool } = await obterOracleDeTeste();
    const [a, b] = [await criarUsuarioDeTeste(pool), await criarUsuarioDeTeste(pool)];
    // Relógio real: linhas de outros testes são de agora e não podem cair no corte de 30 dias.
    const agora = new Date();
    const hash = 'a'.repeat(64);
    const cx = await pool.getConnection();
    try {
      const ins = (u: number, chave: string, dias: number) =>
        cx.execute(
          `INSERT INTO idempotencia (usuario_id, chave, hash_corpo, criado_em)
           VALUES (:u, :c, :h, SYSTIMESTAMP - NUMTODSINTERVAL(:d, 'DAY'))`,
          { u, c: chave, h: hash, d: dias },
        );
      await ins(a.id, 'velha-a', 31);
      await ins(b.id, 'velha-b', 31);
      await ins(a.id, 'recente-a', 29);
      await cx.commit();
      expect(await expurgarIdempotencia(cx, agora)).toBe(2);
      expect(await expurgarIdempotencia(cx, agora)).toBe(0);
    } finally {
      await cx.close();
    }
    const resto = await consultar<{ CHAVE: string }>(
      pool,
      'SELECT chave FROM idempotencia WHERE usuario_id IN (:a, :b)',
      { a: a.id, b: b.id },
    );
    expect(resto.map((r) => r.CHAVE)).toEqual(['recente-a']);
  });
});
