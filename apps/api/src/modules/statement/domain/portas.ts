import type { Competencia, Result } from '../../../shared-kernel';
import type { Fatura, FaturaItem, StatusFatura, StatusItem } from './fatura';

/** Extrai o texto de um PDF em memória: linhas visuais separadas por `\n`, páginas na ordem (D-06, RN-FAT-18). */
export interface ExtratorTextoPdf {
  extrair(bytes: Uint8Array, senha?: string): Promise<Result<string>>;
}

export type NovaFatura = Omit<Fatura, 'id' | 'status' | 'importadaEm' | 'fechadaEm' | 'notaFechamento'>;
export type CabecalhoFatura = Pick<
  Fatura,
  'totalFatura' | 'dataFechamento' | 'dataVencimento' | 'hashArquivo' | 'diferencaExtracao'
>;
export type AtualizacaoItem = {
  id: number;
  status: StatusItem;
  lancamentoId: number | null;
  pontuacao: number | null;
  decisaoUsuario: boolean;
  nota: string | null;
};
export type FaturaListada = Fatura & { meioNome: string; pendencias: number };

/**
 * Faturas e itens do usuário (RN-FAT-01/02/18). Construído com `(cx, usuarioId)`: todo SQL filtra
 * `usuario_id` (RN-ISO-01). Só `fatura` e `fatura_item` persistem; o PDF nunca (RN-FAT-18).
 */
export interface RepositorioFaturas {
  buscarPorHash(hash: string): Promise<{ id: number; importadaEm: Date } | null>;
  buscarPorCompetencia(meioId: number, c: Competencia): Promise<{ id: number; status: StatusFatura } | null>;
  buscar(id: number): Promise<Fatura | null>;
  /** Com `FOR UPDATE`: serializa alterações concorrentes na mesma fatura. */
  buscarParaAtualizar(id: number): Promise<Fatura | null>;
  /** Competência desc, depois nome do meio. */
  listar(): Promise<FaturaListada[]>;
  /**
   * Violação de unicidade de hash ou competência → `faturaJaImportada` (achou o hash; sem data, que depende do
   * fuso: o caso de uso completa) ou `faturaExistente`.
   */
  criar(d: NovaFatura): Promise<Result<number>>;
  /**
   * Total, datas, hash, diferença e `importada_em` (substituição, RN-FAT-01). violação de unicidade do hash
   * (corrida com outra importação do mesmo PDF) → `faturaJaImportada` sem data, como em `criar`.
   */
  substituirCabecalho(id: number, d: CabecalhoFatura): Promise<Result<void>>;
  /**
   * Remove os itens; devolve os `lancamento_id` dos itens `CONFERIDO` (os únicos que marcaram o
   * lançamento, RN-FAT-14). Sugestões PROVAVEL/DIVERGENTE não desmarcam um `conferido` vindo de outro lugar.
   */
  removerItens(faturaId: number): Promise<number[]>;
  /** Apaga a fatura (os itens vão em cascata). Use `removerItens` antes para desmarcar os conferidos. */
  excluir(id: number): Promise<void>;
  inserirItens(faturaId: number, itens: Omit<FaturaItem, 'id'>[]): Promise<void>;
  /** Itens por `ordem`. */
  itens(faturaId: number): Promise<FaturaItem[]>;
  /** Zera `lancamento_id` de todos os itens do lote antes de gravar (por `uq_fi_lancamento`). */
  atualizarItens(m: AtualizacaoItem[]): Promise<void>;
  /** `fechada_em` = relógio da aplicação ao fechar, `NULL` ao reabrir; `nota_fechamento` só ao fechar. */
  definirStatus(id: number, s: { status: StatusFatura; nota: string | null }): Promise<void>;
  /** RN-FAT-04: dentre `ids`, os lançamentos já vinculados a item de OUTRA fatura do usuário. */
  vinculadosEmOutrasFaturas(faturaId: number, ids: number[]): Promise<number[]>;
  /** Todos os lançamentos vinculados a item de fatura do usuário, com a fatura de cada um. */
  vinculos(): Promise<{ lancamentoId: number; faturaId: number }[]>;
}
