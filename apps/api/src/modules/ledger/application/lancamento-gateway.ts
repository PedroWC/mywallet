import type { Centavos, DataCivil, Result } from '../../../shared-kernel';

/** Lançamento do meio na competência, como o `statement` o vê (valor positivo em centavos; RN-FAT-04). */
export interface CandidatoDaFatura {
  id: number;
  data: DataCivil;
  estabelecimento: string;
  valor: Centavos;
  tipo: 'DESPESA' | 'ESTORNO';
  parcelamentoId: number | null;
  parcelaNumero: number | null;
  parcelaTotal: number | null;
  responsavelId: number;
  responsavelNome: string;
  conferido: boolean;
}

export type LancamentoParaConferir = CandidatoDaFatura & { meioPagamentoId: number; competencia: string };

export interface NovoLancamentoDoItem {
  tipo: 'DESPESA' | 'ESTORNO';
  data: DataCivil;
  valor: Centavos;
  estabelecimento: string;
  observacao: string | null;
  meioPagamentoId: number;
  /** `YYYY-MM`. */
  competencia: string;
  responsavelId: number;
  categoriaId: number | null;
}

/**
 * Porta de aplicação do `ledger` consumida pelo `statement` (conferência de fatura, HU-20).
 * Construída com `(cx, usuarioId)`: participa da transação do chamador e filtra por `usuarioId` (RN-ISO-01).
 */
export interface LancamentoGateway {
  /**
   * DESPESA e ESTORNO do meio na competência, por data e id. O filtro de vínculo (RN-FAT-04) é do
   * `statement`. `travar`: caminhos de escrita (importar, reprocessar, desfazer) travam os lançamentos
   * (`FOR UPDATE OF l`) depois da fatura, serializando com a edição no `ledger`.
   */
  candidatos(
    meioId: number,
    competencia: string,
    opcoes?: { travar?: boolean },
  ): Promise<CandidatoDaFatura[]>;
  /**
   * Total lançado (Σ DESPESA − Σ ESTORNO, em centavos) do meio na competência de cada fatura, por id da
   * fatura. Um lançamento em `vinculos` só conta na fatura a que está vinculado (RN-FAT-04). Fatura sem
   * lançamento fica fora do mapa.
   */
  totaisDasFaturas(
    faturas: { id: number; meioId: number; competencia: string }[],
    vinculos: { lancamentoId: number; faturaId: number }[],
  ): Promise<Map<number, Centavos>>;
  /** `null` quando inexistente ou de outro usuário (RN-ISO-03). `travar`: como em `candidatos` (VINCULAR). */
  buscar(id: number, opcoes?: { travar?: boolean }): Promise<LancamentoParaConferir | null>;
  /** Só DESPESA e ESTORNO. Ids alheios ou inexistentes são ignorados; o chamador valida com `buscar`. */
  marcarConferido(ids: number[], conferido: boolean): Promise<void>;
  /**
   * RN-FAT-15: grava valor e/ou data, mantém a competência, `a_confirmar = false`, `conferido = true`.
   * O `statement` passa o valor ABSOLUTO do item (positivo). Valor fora de 1..máximo ou data muito
   * futura voltam como falha, sem gravar. Recusar ajuste em fatura fechada é do `statement`.
   * Lançamento alheio/inexistente: não grava (o `statement` valida com `buscar`).
   */
  ajustarAoItem(id: number, a: { valor?: Centavos; data?: DataCivil }): Promise<Result<void>>;
  /** HU-20 #2: cria já conferido, na competência pedida, sem alerta de duplicidade. */
  criarDoItem(e: NovoLancamentoDoItem): Promise<Result<number>>;
}
