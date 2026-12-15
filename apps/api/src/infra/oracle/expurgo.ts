import { ok, type Relogio } from '../../shared-kernel';
import type { Conexao } from './conexao';
import type { Pool } from './pool';
import { UnitOfWorkOracle } from './unit-of-work';

export const DIAS_RETENCAO_IDEMPOTENCIA = 30;
const LOTE = 1000;
const DIA_MS = 86_400_000;
const UMA_HORA_MS = 3_600_000;

/**
 * Remove chaves de idempotência com mais de 30 dias.
 * Única consulta sem `usuario_id` do sistema: é manutenção (vale para todas as contas) e não
 * devolve dados, só a contagem. Apaga em lotes, com commit a cada lote, para não segurar a tabela.
 */
export async function expurgarIdempotencia(cx: Conexao, agora: Date): Promise<number> {
  const limite = new Date(agora.getTime() - DIAS_RETENCAO_IDEMPOTENCIA * DIA_MS);
  let total = 0;
  for (;;) {
    const r = await cx.execute('DELETE FROM idempotencia WHERE criado_em < :limite AND ROWNUM <= :lote', {
      limite,
      lote: LOTE,
    });
    const n = r.rowsAffected ?? 0;
    await cx.commit();
    total += n;
    if (n < LOTE) return total;
  }
}

type LogExpurgo = {
  info(o: object, m: string): void;
  warn(o: object, m: string): void;
};

/** Rotina diária: roda 60 s após subir e depois a cada `intervaloMs` (24 h). Nunca derruba o processo. */
export function agendarExpurgo(d: {
  pool: Pool;
  relogio: Relogio;
  logger: LogExpurgo;
  intervaloMs?: number;
  atrasoInicialMs?: number;
}): { parar(): void } {
  const uow = new UnitOfWorkOracle(d.pool);
  const executar = async (): Promise<void> => {
    try {
      let removidas = 0;
      await uow.executar(async (cx) => {
        removidas = await expurgarIdempotencia(cx, d.relogio.agora());
        return ok(removidas);
      });
      d.logger.info({ removidas }, 'expurgo de idempotencia');
    } catch (erro) {
      d.logger.warn(
        { erro: erro instanceof Error ? erro.name : 'desconhecido' },
        'falha no expurgo de idempotencia',
      );
    }
  };
  const inicial = setTimeout(() => void executar(), d.atrasoInicialMs ?? 60_000);
  const periodico = setInterval(() => void executar(), d.intervaloMs ?? 24 * UMA_HORA_MS);
  inicial.unref();
  periodico.unref();
  return {
    parar() {
      clearTimeout(inicial);
      clearInterval(periodico);
    },
  };
}
