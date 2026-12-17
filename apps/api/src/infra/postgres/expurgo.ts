import type { Relogio } from '../../shared-kernel';
import type { Conexao } from './conexao';
import { executar } from './linhas';
import type { Pool } from './pool';

export const DIAS_RETENCAO_IDEMPOTENCIA = 30;
const LOTE = 1000;
const DIA_MS = 86_400_000;
const UMA_HORA_MS = 3_600_000;

/**
 * Remove chaves de idempotência com mais de 30 dias.
 * Única consulta sem `usuario_id` do sistema: é manutenção (vale para todas as contas) e não
 * devolve dados, só a contagem. Apaga em lotes e, fora de transação explícita, cada lote já é
 * confirmado ao terminar, para não segurar a tabela.
 */
export async function expurgarIdempotencia(cx: Conexao, agora: Date): Promise<number> {
  const limite = new Date(agora.getTime() - DIAS_RETENCAO_IDEMPOTENCIA * DIA_MS);
  let total = 0;
  for (;;) {
    const n = await executar(
      cx,
      'DELETE FROM idempotencia WHERE id IN (SELECT id FROM idempotencia WHERE criado_em < $1 LIMIT $2)',
      [limite, LOTE],
    );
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
  const rodar = async (): Promise<void> => {
    try {
      const cx = await d.pool.connect();
      try {
        const removidas = await expurgarIdempotencia(cx, d.relogio.agora());
        d.logger.info({ removidas }, 'expurgo de idempotencia');
      } finally {
        cx.release();
      }
    } catch (erro) {
      d.logger.warn(
        { erro: erro instanceof Error ? erro.name : 'desconhecido' },
        'falha no expurgo de idempotencia',
      );
    }
  };
  const inicial = setTimeout(() => void rodar(), d.atrasoInicialMs ?? 60_000);
  const periodico = setInterval(() => void rodar(), d.intervaloMs ?? 24 * UMA_HORA_MS);
  inicial.unref();
  periodico.unref();
  return {
    parar() {
      clearTimeout(inicial);
      clearInterval(periodico);
    },
  };
}
