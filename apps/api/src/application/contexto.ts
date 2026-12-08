export type Papel = 'ADMIN' | 'USER';

export interface ContextoExecucao {
  readonly usuarioId: number;
  readonly papel: Papel;
  readonly requestId: string;
  readonly ip?: string;
}
