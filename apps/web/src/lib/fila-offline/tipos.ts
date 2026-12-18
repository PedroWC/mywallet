import type { CorpoLancamento } from '../../features/lancamentos/api';

export type EstadoItem = 'PENDENTE' | 'ENVIANDO' | 'ATENCAO';

/** Lançamento guardado no aparelho à espera de envio. Datas em ISO UTC; o corpo é o do `POST /lancamentos`. */
export interface ItemFila {
  id: string;
  usuarioId: string;
  /** `Idempotency-Key` fixa do item: o reenvio nunca a renova (RNF-21). */
  chave: string;
  corpo: CorpoLancamento;
  criadoEm: string;
  estado: EstadoItem;
  motivo: string | null;
  /** O servidor avisou possível duplicidade: o usuário pode confirmar com "Salvar mesmo assim". */
  duplicidade?: boolean;
  tentativas: number;
  proximaTentativaEm: string | null;
}

/** Falha de gravação no aparelho (cota cheia, banco bloqueado). */
export class ErroArmazem extends Error {
  constructor(mensagem: string, causa?: unknown) {
    super(mensagem, { cause: causa });
    this.name = 'ErroArmazem';
  }
}

/** Persistência local da fila e da cópia dos cadastros, sempre separadas por `usuarioId` (RN-ISO). */
export interface ArmazemFila {
  disponivel(): Promise<boolean>;
  adicionar(item: ItemFila): Promise<void>;
  /** Do usuário pedido, em ordem de `criadoEm`. */
  listar(usuarioId: string): Promise<ItemFila[]>;
  atualizar(item: ItemFila): Promise<void>;
  remover(id: string): Promise<void>;
  /** Apaga fila e cadastros do usuário, preservando os dos outros. */
  apagarDoUsuario(usuarioId: string): Promise<void>;
  lerCadastro(usuarioId: string, chave: string): Promise<unknown | null>;
  gravarCadastro(usuarioId: string, chave: string, valor: unknown): Promise<void>;
}
