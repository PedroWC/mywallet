import type { Pool } from '../../src/infra/postgres/pool';
import type { Limites, StatusAssinatura } from '../../src/shared-kernel';

const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const codigoAleatorio = () =>
  `T_${Array.from({ length: 10 }, () => LETRAS[Math.floor(Math.random() * LETRAS.length)]).join('')}`;

/** Cria um plano de teste (fora do catálogo real) e devolve o id. */
export async function criarPlanoDeTeste(
  pool: Pool,
  limites: Limites,
  nome = 'Plano de teste',
): Promise<number> {
  const r = await pool.query<{ id: number }>(
    `INSERT INTO plano (codigo, nome, limites) VALUES ($1, $2, $3::jsonb) RETURNING id`,
    [codigoAleatorio(), nome, JSON.stringify(limites)],
  );
  return (r.rows[0] as { id: number }).id;
}

/** Põe o usuário num plano de teste com os limites dados (upsert da única assinatura, RN-PLA-01). */
export async function atribuirPlano(
  pool: Pool,
  usuarioId: number,
  limites: Limites,
  opcoes: { status?: StatusAssinatura; limitesExtra?: Limites } = {},
): Promise<number> {
  const planoId = await criarPlanoDeTeste(pool, limites);
  await pool.query(
    `INSERT INTO assinatura (usuario_id, plano_id, status, limites_extra) VALUES ($1, $2, $3, $4::jsonb)
     ON CONFLICT (usuario_id) DO UPDATE
        SET plano_id = EXCLUDED.plano_id, status = EXCLUDED.status, limites_extra = EXCLUDED.limites_extra,
            fim_em = NULL, plano_apos_fim_id = NULL`,
    [usuarioId, planoId, opcoes.status ?? 'ATIVA', JSON.stringify(opcoes.limitesExtra ?? {})],
  );
  return planoId;
}
