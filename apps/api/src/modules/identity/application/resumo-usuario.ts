import type { LimitesTokenDto } from '@extrato/shared';
import type { Limites, PrazoEfetivo, StatusAssinatura } from '../../../shared-kernel';
import type { UsoDeCota } from '../domain/plano';
import type { Papel, StatusUsuario, Usuario } from '../domain/usuario';

/** Único formato de usuário visto pelo admin: dados de conta, nunca financeiros (RN-USR-08). */
export interface UsuarioResumoAdmin {
  id: number;
  nome: string;
  email: string;
  papel: Papel;
  status: StatusUsuario;
  ultimoAcessoEm: Date | null;
  emailVerificado: boolean;
  /** Só a listagem preenche (RN-USR-13). */
  limitesToken?: LimitesTokenDto;
  /** Só a listagem preenche (D-11): plano, status e contagens, nunca valores. */
  assinatura?: {
    /** Plano efetivo: vencido o prazo, é o de volta. */
    plano: { id: number; codigo: string; nome: string };
    status: StatusAssinatura;
    limitesExtra: Limites;
    prazo: PrazoEfetivo;
    uso: UsoDeCota;
  };
}

export function resumoDoUsuario(u: Usuario): UsuarioResumoAdmin {
  return {
    id: u.id,
    nome: u.nome,
    email: u.email,
    papel: u.papel,
    status: u.status,
    ultimoAcessoEm: u.ultimoLoginEm,
    emailVerificado: u.emailVerificadoEm !== null,
  };
}
