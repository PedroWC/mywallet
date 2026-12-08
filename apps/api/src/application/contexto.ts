export type Papel = 'ADMIN' | 'USER';

export interface ContextoAnonimo {
  readonly usuarioId: null;
  readonly papel: null;
  readonly requestId: string;
  readonly ip?: string;
}

export interface ContextoAutenticado {
  readonly usuarioId: number;
  readonly papel: Papel;
  readonly requestId: string;
  readonly ip?: string;
}

export type ContextoExecucao = ContextoAnonimo | ContextoAutenticado;
