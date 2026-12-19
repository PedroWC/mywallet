import type { Relogio } from '../../../shared-kernel';
import type { ConsultaCadastros } from '../../registry/application/consulta-cadastros';
import type { AbastecimentoVisao } from '../domain/abastecimento';
import type { LancamentoVisao } from '../domain/lancamento';
import type { RepositoriosLedger } from '../domain/repositorios';
import type { FaturaFechadaGateway, VinculoFaturaGateway } from './fatura-gateways';

export interface DepsLedger<Cx> {
  repos: (cx: Cx, usuarioId: number) => RepositoriosLedger;
  cadastros: (cx: Cx, usuarioId: number) => ConsultaCadastros;
  faturaFechada: (cx: Cx, usuarioId: number) => FaturaFechadaGateway;
  vinculoFatura: (cx: Cx, usuarioId: number) => VinculoFaturaGateway;
  relogio: Relogio;
  sha256: (texto: string) => string;
}

/** Lançamento devolvido pelos casos de uso, com a marca de fatura fechada do gateway (RN-LAN-09). */
export type LancamentoDetalhado = LancamentoVisao & {
  emFaturaFechada: boolean;
  /** Só em despesa com veículo escolhido (RN-VEI-02). */
  abastecimento: AbastecimentoVisao | null;
};

export async function detalhar<Cx>(
  deps: DepsLedger<Cx>,
  cx: Cx,
  usuarioId: number,
  l: LancamentoVisao,
): Promise<LancamentoDetalhado> {
  const abastecimento = (await deps.repos(cx, usuarioId).abastecimentos.dosLancamentos([l.id])).get(l.id);
  return {
    ...l,
    emFaturaFechada: await deps.faturaFechada(cx, usuarioId).emFaturaFechada(l.id),
    abastecimento: abastecimento ?? null,
  };
}

/** Várias de uma vez: uma consulta por lote ao gateway, sem N+1. */
export async function detalharVarios<Cx>(
  deps: DepsLedger<Cx>,
  cx: Cx,
  usuarioId: number,
  ls: LancamentoVisao[],
): Promise<LancamentoDetalhado[]> {
  if (ls.length === 0) return [];
  const fechados = await deps.faturaFechada(cx, usuarioId).emFaturaFechadaVarios(ls.map((l) => l.id));
  const abastecimentos = await deps.repos(cx, usuarioId).abastecimentos.dosLancamentos(ls.map((l) => l.id));
  return ls.map((l) => ({
    ...l,
    emFaturaFechada: fechados.has(l.id),
    abastecimento: abastecimentos.get(l.id) ?? null,
  }));
}
