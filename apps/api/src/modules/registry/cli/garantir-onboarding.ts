import type { Pool } from '../../../infra/oracle/pool';
import { UnitOfWorkOracle } from '../../../infra/oracle/unit-of-work';
import { ok } from '../../../shared-kernel';
import { OnboardingOracle } from '../infra/onboarding-oracle';

/** Só `code`/`errorNum` do erro (sem mensagem, que pode trazer nome, e-mail ou valores). */
export function descreverFalha(e: unknown): string {
  const { code, errorNum } = (typeof e === 'object' && e !== null ? e : {}) as {
    code?: unknown;
    errorNum?: unknown;
  };
  const partes = [`code=${typeof code === 'string' ? code : 'desconhecido'}`];
  if (typeof errorNum === 'number') partes.push(`errorNum=${errorNum}`);
  return partes.join(' ');
}

/** Backfill: garante o onboarding financeiro de todos os usuários (uma UoW por usuário). */
export async function executarGarantirOnboarding(d: {
  pool: Pool;
  saida: (linha: string) => void;
}): Promise<number> {
  const cx = await d.pool.getConnection();
  let usuarios: { id: number; nome: string }[];
  try {
    const r = await cx.execute<{ ID: number; NOME: string }>('SELECT id, nome FROM usuario ORDER BY id');
    usuarios = (r.rows ?? []).map((l) => ({ id: l.ID, nome: l.NOME }));
  } finally {
    await cx.close();
  }
  const uow = new UnitOfWorkOracle(d.pool);
  const onboarding = new OnboardingOracle();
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
  const { criarPool } = await import('../../../infra/oracle/pool');
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL não definida.');
    process.exit(1);
  }
  const pool = await criarPool(url, { min: 1, max: 1 });
  let codigo = 1;
  try {
    codigo = await executarGarantirOnboarding({ pool, saida: (l) => console.log(l) });
  } catch (e) {
    console.error(`Falha ao garantir o onboarding (${descreverFalha(e)}).`);
  } finally {
    await pool.close(0);
  }
  process.exit(codigo);
}
