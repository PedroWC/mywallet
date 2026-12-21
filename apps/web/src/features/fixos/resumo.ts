import type { RecorrenciaDto } from '@extrato/shared';

export interface ResumoDeFixos {
  /** Soma, em centavos, dos fixos ativos de despesa. */
  saem: number;
  /** Soma, em centavos, dos fixos ativos de receita. */
  entram: number;
  /** Ativos sem valor de referência (valor padrão não positivo): ficam fora das somas. */
  semReferencia: number;
}

/**
 * UX-04 (CA-F01): quanto sai e quanto entra por mês pelos fixos ativos. Só `ATIVA` conta (pausado e
 * encerrado não geram lançamento); aporte à reserva não é despesa nem receita, então fica fora.
 * Inteiros em centavos, sem ponto flutuante (RNF-19).
 */
export function resumirFixos(itens: RecorrenciaDto[]): ResumoDeFixos {
  let saem = 0;
  let entram = 0;
  let semReferencia = 0;
  for (const f of itens) {
    if (f.situacao !== 'ATIVA' || f.tipo === 'APORTE_RESERVA') continue;
    if (f.valorPadrao <= 0) {
      semReferencia += 1;
      continue;
    }
    if (f.tipo === 'DESPESA') saem += f.valorPadrao;
    else entram += f.valorPadrao;
  }
  return { saem, entram, semReferencia };
}

const PESO: Record<RecorrenciaDto['situacao'], number> = { ATIVA: 0, PAUSADA: 1, ENCERRADA: 2 };

/** UX-04 (CA-F02): ordem crescente do dia do mês; pausados e encerrados vão para o fim. */
export function ordenarPorDia(itens: RecorrenciaDto[]): RecorrenciaDto[] {
  return [...itens].sort(
    (a, b) =>
      PESO[a.situacao] - PESO[b.situacao] || a.diaMes - b.diaMes || a.descricao.localeCompare(b.descricao),
  );
}
