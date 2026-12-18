import type { LimitesTokenDto } from '@extrato/shared';
import type { Papel, StatusUsuario, Usuario } from '../domain/usuario';

/** Único formato de usuário visto pelo admin: dados de conta, nunca financeiros (RN-USR-08). */
export interface UsuarioResumoAdmin {
  id: number;
  nome: string;
  email: string;
  papel: Papel;
  status: StatusUsuario;
  ultimoAcessoEm: Date | null;
  /** Só a listagem preenche (RN-USR-13). */
  limitesToken?: LimitesTokenDto;
}

export function resumoDoUsuario(u: Usuario): UsuarioResumoAdmin {
  return {
    id: u.id,
    nome: u.nome,
    email: u.email,
    papel: u.papel,
    status: u.status,
    ultimoAcessoEm: u.ultimoLoginEm,
  };
}
