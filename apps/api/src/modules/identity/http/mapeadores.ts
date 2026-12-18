import type {
  ConviteCriadoDto,
  ConviteDto,
  EventoAuditoriaDto,
  SessaoDto,
  UsuarioAdminDto,
} from '@extrato/shared';
import type { ConviteEmitido, ConviteResumo } from '../application/emissao-convite';
import type { UsuarioResumoAdmin } from '../application/resumo-usuario';
import type { SessaoEmitida } from '../application/sessao';
import type { RegistroAuditoria } from '../domain/repositorios';

/** O refresh token nunca entra no corpo: vai só no cookie. */
export function paraSessaoDto(s: SessaoEmitida): SessaoDto {
  return {
    accessToken: s.accessToken,
    expiraEm: s.accessExpiraEm.toISOString(),
    usuario: {
      id: String(s.usuario.id),
      nome: s.usuario.nome,
      email: s.usuario.email,
      papel: s.usuario.papel,
    },
  };
}

export function paraConviteDto(c: ConviteResumo): ConviteDto {
  return {
    id: String(c.id),
    email: c.email,
    papel: c.papel,
    status: c.status,
    expiraEm: c.expiraEm.toISOString(),
    criadoEm: c.criadoEm.toISOString(),
  };
}

export function paraConviteCriadoDto(e: ConviteEmitido): ConviteCriadoDto {
  return { convite: paraConviteDto(e.convite), link: e.link, emailEnviado: e.emailEnviado };
}

export function paraUsuarioAdminDto(u: UsuarioResumoAdmin): UsuarioAdminDto {
  return {
    id: String(u.id),
    nome: u.nome,
    email: u.email,
    papel: u.papel,
    status: u.status,
    ultimoAcessoEm: u.ultimoAcessoEm?.toISOString() ?? null,
    ...(u.limitesToken === undefined ? {} : { limitesToken: u.limitesToken }),
  };
}

export function paraEventoAuditoriaDto(r: RegistroAuditoria): EventoAuditoriaDto {
  return {
    id: String(r.id),
    criadoEm: r.criadoEm.toISOString(),
    acao: r.acao,
    ator: r.ator ? { id: String(r.ator.id), nome: r.ator.nome } : null,
    alvo: r.alvo ? { id: String(r.alvo.id), nome: r.alvo.nome } : null,
    ip: r.ip,
    detalhe: r.detalhe,
  };
}
