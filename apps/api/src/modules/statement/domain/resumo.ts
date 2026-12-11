import { STATUS_PENDENTES } from '@extrato/shared';
import { type Centavos, falha, ok, type Result } from '../../../shared-kernel';
import type { LancamentoCandidato } from './casamento/regras';
import { faturaComPendencias, notaFechamentoObrigatoria } from './erros';
import type { FaturaItem, StatusItem } from './fatura';

export type ContagemPorStatus = Record<StatusItem, number>;

export function contarPorStatus(itens: readonly Pick<FaturaItem, 'status'>[]): ContagemPorStatus {
  const c: ContagemPorStatus = {
    PENDENTE: 0,
    CONFERIDO: 0,
    PROVAVEL: 0,
    DIVERGENTE: 0,
    SO_NA_FATURA: 0,
    DUPLICADO: 0,
    IGNORADO: 0,
  };
  for (const i of itens) c[i.status]++;
  return c;
}

/** Total lançado no cartão na competência: Σ DESPESA − Σ ESTORNO. */
export function totalLancado(candidatos: readonly LancamentoCandidato[]): Centavos {
  return candidatos.reduce((s, c) => s + (c.tipo === 'ESTORNO' ? -c.valor : c.valor), 0);
}

/** RN-FAT-12: lançamentos sem item vinculado (sugestões PROVAVEL e DIVERGENTE contam como vínculo). */
export function naoApareceram(
  candidatos: readonly LancamentoCandidato[],
  itens: readonly Pick<FaturaItem, 'lancamentoId'>[],
): LancamentoCandidato[] {
  const vinculados = new Set(itens.map((i) => i.lancamentoId).filter((id) => id !== null));
  return candidatos.filter((c) => !vinculados.has(c.id));
}

export function pendencias(contagem: ContagemPorStatus): { status: StatusItem; quantidade: number }[] {
  return STATUS_PENDENTES.filter((s) => contagem[s] > 0).map((status) => ({
    status,
    quantidade: contagem[status],
  }));
}

/** RN-FAT-17: sem pendências; diferença ≠ 0 exige nota. */
export function validarFechamento(c: {
  contagem: ContagemPorStatus;
  diferenca: Centavos;
  nota: string | null;
}): Result<void> {
  const p = pendencias(c.contagem);
  if (p.length > 0) return falha(faturaComPendencias(p));
  if (c.diferenca !== 0 && !c.nota?.trim()) return falha(notaFechamentoObrigatoria());
  return ok(undefined);
}
