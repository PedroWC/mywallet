import { describe, expect, test } from 'bun:test';
import { obterOracleDeTeste, consultar as sql } from '../../support/oracle';
import { criarAppDeTeste, criarDoisUsuarios, emitirAccessToken, ROTAS_ADMIN } from '../../support/usuarios';

describe('isolamento entre dois usuários', () => {
  test('RNF-05 / RN-USR-08: USER (A) nas rotas de admin → 403 e B segue intacto', async () => {
    const { pool } = await obterOracleDeTeste();
    const app = await criarAppDeTeste();
    const { a, b } = await criarDoisUsuarios(pool);
    const token = await emitirAccessToken(a);
    const [antes] = await sql<{ N: number }>(pool, 'SELECT COUNT(*) AS n FROM convite');

    for (const r of ROTAS_ADMIN) {
      const res = await app.request(`/api/v1${r.caminho(b.id)}`, {
        method: r.metodo,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(r.corpo === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(r.corpo === undefined ? {} : { body: JSON.stringify(r.corpo) }),
      });
      expect(res.status, `${r.metodo} ${r.caminho(b.id)}`).toBe(403);
      expect((await res.json()).code).toBe('ACESSO_NEGADO');
    }

    const [linhaB] = await sql<{ STATUS: string; PAPEL: string }>(
      pool,
      'SELECT status, papel FROM usuario WHERE id = :id',
      { id: b.id },
    );
    expect(linhaB).toEqual({ STATUS: 'ATIVO', PAPEL: 'USER' });
    const [depois] = await sql<{ N: number }>(pool, 'SELECT COUNT(*) AS n FROM convite');
    expect(depois?.N).toBe(antes?.N ?? -1);
  });

  test('GET /eu devolve sempre o próprio usuário', async () => {
    const { pool } = await obterOracleDeTeste();
    const app = await criarAppDeTeste();
    const { a, b } = await criarDoisUsuarios(pool);
    for (const u of [a, b]) {
      const res = await app.request('/api/v1/eu', {
        headers: { Authorization: `Bearer ${await emitirAccessToken(u)}` },
      });
      expect(res.status).toBe(200);
      expect((await res.json()).id).toBe(String(u.id));
    }
  });
});
