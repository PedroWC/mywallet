import type { Relogio } from '../../../shared-kernel';
import type { ConsultaCadastros } from '../../registry/application/consulta-cadastros';
import type { LancamentoVisao } from '../domain/lancamento';
import type { FaturaFechadaGateway } from '../domain/portas';
import type { RepositoriosLedger } from '../domain/repositorios';

export interface DepsLedger<Cx> {
  repos: (cx: Cx, usuarioId: number) => RepositoriosLedger;
  cadastros: (cx: Cx, usuarioId: number) => ConsultaCadastros;
  faturaFechada: (cx: Cx, usuarioId: number) => FaturaFechadaGateway;
  relogio: Relogio;
  sha256: (texto: string) => string;
}

/** Lançamento devolvido pelos casos de uso, com a marca de fatura fechada do gateway (RN-LAN-09). */
export type LancamentoDetalhado = LancamentoVisao & { emFaturaFechada: boolean };

export async function detalhar<Cx>(
  deps: DepsLedger<Cx>,
  cx: Cx,
  usuarioId: number,
  l: LancamentoVisao,
): Promise<LancamentoDetalhado> {
  return { ...l, emFaturaFechada: await deps.faturaFechada(cx, usuarioId).emFaturaFechada(l.id) };
}
