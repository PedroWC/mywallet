export type Papel = 'ADMIN' | 'SUPORTE' | 'FINANCEIRO' | 'USER';
export type StatusUsuario = 'ATIVO' | 'BLOQUEADO';

export interface Usuario {
  readonly id: number;
  readonly email: string;
  readonly nome: string;
  readonly senhaHash: string;
  readonly papel: Papel;
  readonly status: StatusUsuario;
  readonly falhasLogin: number;
  readonly bloqueadoAte: Date | null;
  readonly ultimoLoginEm: Date | null;
  /** E1: quando o e-mail foi provado (convite ou confirmação); nulo = ainda não verificado. */
  readonly emailVerificadoEm: Date | null;
  readonly criadoEm: Date;
}
