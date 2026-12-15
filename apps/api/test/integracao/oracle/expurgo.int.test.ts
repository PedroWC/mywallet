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
      // Contagem relativa: outro arquivo pode ter deixado linhas velhas no mesmo banco.
      const velhas = async () => {
        const r = await cx.execute<{ N: number }>(
          'SELECT COUNT(*) AS n FROM idempotencia WHERE criado_em < :limite',
          { limite: new Date(agora.getTime() - 30 * 86_400_000) },
        );
        return r.rows?.[0]?.N ?? 0;
      };
      const antes = await velhas();
      await ins(a.id, 'velha-a', 31);
      await ins(b.id, 'velha-b', 31);
      await ins(a.id, 'recente-a', 29);
      await cx.commit();
      expect(await velhas()).toBe(antes + 2);
      expect(await expurgarIdempotencia(cx, agora)).toBe(antes + 2);
      expect(await velhas()).toBe(0);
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
