/**
 * Portas que o `ledger` consome do `statement` (RN-LAN-08/09). A implementação lê `fatura` e
 * `fatura_item` no `statement` e é ligada pela raiz de composição; o `ledger` não lê essas tabelas.
 */

/** RN-LAN-09, HU-22 #1: lançamento vinculado a item de fatura `FECHADA` do usuário. */
export interface FaturaFechadaGateway {
  emFaturaFechada(lancamentoId: number): Promise<boolean>;
  /** Os ids, dentre `ids`, que estão em fatura fechada (uma consulta por lote, sem N+1). */
  emFaturaFechadaVarios(ids: number[]): Promise<Set<number>>;
  /**
   * Caminho de escrita: trava (`FOR UPDATE`) as faturas com itens ligados a estes lançamentos e só
   * então diz quais estão em fatura fechada. Serializa a edição com fechar, reabrir e resolver itens.
   */
  travarEVerificar(ids: number[]): Promise<Set<number>>;
}

/** RN-LAN-08: devolve a `SO_NA_FATURA` os itens de fatura em conferência ligados a estes lançamentos. */
export interface VinculoFaturaGateway {
  desvincular(lancamentoIds: number[]): Promise<void>;
}

/** Sem fatura (testes do ledger isolado). */
export class FaturaFechadaSempreAberta implements FaturaFechadaGateway {
  async emFaturaFechada(_lancamentoId: number): Promise<boolean> {
    return false;
  }

  async emFaturaFechadaVarios(_ids: number[]): Promise<Set<number>> {
    return new Set();
  }

  async travarEVerificar(_ids: number[]): Promise<Set<number>> {
    return new Set();
  }
}

/** No-op (testes do ledger isolado). */
export class SemVinculoFatura implements VinculoFaturaGateway {
  async desvincular(_lancamentoIds: number[]): Promise<void> {}
}
