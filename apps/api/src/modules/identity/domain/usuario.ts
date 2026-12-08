export type Papel = 'ADMIN' | 'USER';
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
  readonly criadoEm: Date;
}
