import type { Result } from '../../../shared-kernel';
import type { PlanilhaLida } from './planilha';

export interface LeitorDePlanilha {
  ler(bytes: Uint8Array): Promise<Result<PlanilhaLida>>;
}

/** Dados persistidos de uma importação: só contagens, mapa e relatório `{ aba, linha, motivo }` (sem valores). */
export interface DadosImportacao {
  arquivoNome: string;
  hashArquivo: string;
  linhasLidas: number;
  linhasImportadas: number;
  linhasIgnoradas: number;
  /** JSON do mapeamento aplicado. */
  mapeamento: string;
  /** JSON com contagens e problemas `{ aba, linha, motivo }`. */
  relatorio: string;
}

/** Registro `importacao` do usuário (status `CONCLUIDA`). Construído com `(cx, usuarioId)`. */
export interface RepositorioImportacoes {
  registrar(d: DadosImportacao): Promise<number>;
  /** Fecha as contagens depois da gravação (o id é preciso antes, para `lancamento.importacao_id`). */
  concluir(id: number, d: Pick<DadosImportacao, 'linhasImportadas' | 'relatorio'>): Promise<void>;
}
