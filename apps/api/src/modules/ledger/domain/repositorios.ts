import type { Centavos, DataCivil } from '../../../shared-kernel';
import type { FiltroLancamentos } from './filtro';
import type { DadosLancamento, Lancamento, LancamentoVisao, TipoLancamento } from './lancamento';

/** Ids `null` quando o item está inativo. */
export interface SugestaoEstabelecimento {
  estabelecimento: string;
  tipo: TipoLancamento;
  meioPagamentoId: number | null;
  responsavelId: number | null;
  categoriaId: number | null;
}

/** Construído com `(cx, usuarioId)`; filtra por `usuarioId` (RN-ISO-01). */
export interface RepositorioLancamentos {
  inserir(d: DadosLancamento): Promise<number>;
  buscar(id: number): Promise<LancamentoVisao | null>;
  /** `SELECT ... FOR UPDATE`. */
  buscarParaAtualizar(id: number): Promise<Lancamento | null>;
  atualizar(id: number, d: DadosLancamento): Promise<void>;
  excluir(id: number): Promise<void>;
  /** Até 3, mais recentes. */
  buscarDuplicados(c: {
    data: DataCivil;
    valor: Centavos;
    estabelecimentoNormalizado: string;
    excetoId?: number;
  }): Promise<LancamentoVisao[]>;
  listar(
    f: FiltroLancamentos,
    p: { pagina: number; tamanho: number },
  ): Promise<{ itens: LancamentoVisao[]; total: number; saidas: Centavos; entradas: Centavos }>;
  sugerir(prefixoNormalizado: string, limite: number): Promise<SugestaoEstabelecimento[]>;
  ultimoMeioAtivoUsado(): Promise<number | null>;
}

export interface RepositorioIdempotencia {
  reservar(
    chave: string,
    hash: string,
  ): Promise<{ reservada: true } | { reservada: false; hash: string; lancamentoId: number | null }>;
  vincular(chave: string, lancamentoId: number): Promise<void>;
}

export interface RepositoriosLedger {
  lancamentos: RepositorioLancamentos;
  idempotencia: RepositorioIdempotencia;
}
