import type { Centavos, DataCivil } from '../../../shared-kernel';

/** Limite da coluna `estabelecimento` (caracteres): o texto importado acima disso é cortado. */
export const MAX_ESTABELECIMENTO_IMPORTADO = 200;

/** Corta por ponto de código (o Oracle conta caracteres; `slice` partiria pares substitutos). */
export function cortarPorPontoDeCodigo(s: string, max: number): string {
  const cps = Array.from(s);
  return cps.length <= max ? s : cps.slice(0, max).join('');
}

/** Linha da planilha pronta para virar lançamento (HU-25, UC-14). */
export interface LancamentoImportado {
  tipo: 'DESPESA' | 'RECEITA' | 'ESTORNO';
  data: DataCivil;
  /** `YYYY-MM` da aba (competência imposta, RN-IMP-01). */
  competencia: string;
  estabelecimento: string;
  observacao: string | null;
  valor: Centavos;
  meioPagamentoId: number;
  responsavelId: number;
  categoriaId: number | null;
  pagoComReserva: boolean;
  conferido: boolean;
  /** SHA-256 hex da chave de idempotência (RN-IMP-06). */
  chaveImportacao: string;
}

/**
 * Porta de aplicação do `ledger` consumida pelo `importing`: grava lançamentos importados
 * de forma idempotente por `chave_importacao` (RN-IMP-06). Construída com `(cx, usuarioId)`.
 */
export interface GravadorDeImportados {
  /** Quais das chaves já existem para o usuário. */
  existentes(chaves: string[]): Promise<Set<string>>;
  /** Grava as linhas; as que colidem com chave já gravada contam em `jaExistentes`. */
  gravar(
    linhas: LancamentoImportado[],
    importacaoId: number,
  ): Promise<{ gravados: number; jaExistentes: number }>;
}
