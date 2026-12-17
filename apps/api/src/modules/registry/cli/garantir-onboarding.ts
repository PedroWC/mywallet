import type { Pool } from '../../../infra/postgres/pool';
import { UnitOfWorkPostgres } from '../../../infra/postgres/unit-of-work';
import { ok } from '../../../shared-kernel';
import { OnboardingPostgres } from '../infra/onboarding-postgres';

/** Só o SQLSTATE e o nome da constraint (sem mensagem, que pode trazer nome, e-mail ou valores). */
export function descreverFalha(e: unknown): string {
  const { code, constraint } = (typeof e === 'object' && e !== null ? e : {}) as {
    code?: unknown;
    constraint?: unknown;
  };
  const partes = [`code=${typeof code === 'string' ? code : 'desconhecido'}`];
  if (typeof constraint === 'string') partes.push(`constraint=${constraint}`);
  return partes.join(' ');
}

/** Backfill: garante o onboarding financeiro de todos os usuários (uma UoW por usuário). */
export async function executarGarantirOnboarding(d: {
  pool: Pool;
  saida: (linha: string) => void;
}): Promise<number> {
  const { rows: usuarios } = await d.pool.query<{ id: number; nome: string }>(
    'SELECT id, nome FROM usuario ORDER BY id',
  );
  const uow = new UnitOfWorkPostgres(d.pool);
  const onboarding = new OnboardingPostgres();
  let criados = 0;
  let prontos = 0;
  let codigo = 0;
  for (const u of usuarios) {
    try {
      const r = await uow.executar(async (c) => ok(await onboarding.garantir(c, u.id, u.nome)));
      if (r.ok && r.valor.criado) criados++;
      else prontos++;
    } catch (e) {
      d.saida(`Falha no usuário ${u.id} (${descreverFalha(e)}).`);
      codigo = 1;
    }
  }
  d.saida(`Onboarding concluído: ${criados} usuário(s) atualizado(s), ${prontos} já estavam prontos.`);
  return codigo;
}

if (import.meta.main) {
  const { criarPool } = await import('../../../infra/postgres/pool');
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL não definida.');
    process.exit(1);
  }
  const pool = criarPool(url, { max: 1 });
  let codigo = 1;
  try {
    codigo = await executarGarantirOnboarding({ pool, saida: (l) => console.log(l) });
  } catch (e) {
    console.error(`Falha ao garantir o onboarding (${descreverFalha(e)}).`);
  } finally {
    await pool.end();
  }
  process.exit(codigo);
}
