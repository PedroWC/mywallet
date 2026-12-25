import type {
  ConfiguracaoCadastroDto,
  ConviteCriadoDto,
  ConviteDto,
  EventoAuditoriaDto,
  MeuPlanoDto,
  PlanoDto,
  PrazoDoPlanoDto,
  SessaoDto,
  UsuarioAdminDto,
} from '@extrato/shared';
import type { PrazoEfetivo } from '../../../shared-kernel';
import type { SituacaoDoCadastro } from '../application/configurar-cadastro';
import type { MeuPlano } from '../application/consultar-meu-plano';
import type { ConviteEmitido, ConviteResumo } from '../application/emissao-convite';
import type { UsuarioResumoAdmin } from '../application/resumo-usuario';
import type { SessaoEmitida } from '../application/sessao';
import type { Plano } from '../domain/plano';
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
      aceiteNecessario: s.usuario.aceiteNecessario,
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

const paraPrazoDto = (p: PrazoEfetivo): PrazoDoPlanoDto => ({
  origem: p.origem,
  cortesiaAte: p.cortesiaAte?.toISOString() ?? null,
  testeAte: p.testeAte?.toISOString() ?? null,
  pagoAte: p.pagoAte?.toISOString() ?? null,
  emCarencia: p.emCarencia,
  renovacaoCancelada: p.renovacaoCancelada,
});

export function paraUsuarioAdminDto(u: UsuarioResumoAdmin): UsuarioAdminDto {
  return {
    id: String(u.id),
    nome: u.nome,
    email: u.email,
    papel: u.papel,
    status: u.status,
    ultimoAcessoEm: u.ultimoAcessoEm?.toISOString() ?? null,
    emailVerificado: u.emailVerificado,
    ...(u.limitesToken === undefined ? {} : { limitesToken: u.limitesToken }),
    ...(u.assinatura === undefined
      ? {}
      : {
          assinatura: {
            plano: { ...u.assinatura.plano, id: String(u.assinatura.plano.id) },
            status: u.assinatura.status,
            limitesExtra: u.assinatura.limitesExtra,
            ...paraPrazoDto(u.assinatura.prazo),
            uso: u.assinatura.uso,
          },
        }),
  };
}

export function paraConfiguracaoCadastroDto(s: SituacaoDoCadastro): ConfiguracaoCadastroDto {
  return {
    modo: s.modo,
    modoEfetivo: s.modoEfetivo,
    limiteUsuarios: s.limiteUsuarios,
    contas: s.contas,
    aguardando: s.aguardando,
    faltas: s.faltas,
    atualizadoEm: s.atualizadoEm.toISOString(),
  };
}

export function paraPlanoDto(p: Plano): PlanoDto {
  return {
    id: String(p.id),
    codigo: p.codigo,
    nome: p.nome,
    ativo: p.ativo,
    padrao: p.padrao,
    limites: p.limites,
    funcionalidades: p.funcionalidades,
    precoMensalCentavos: p.precoMensal,
    atualizadoEm: p.atualizadoEm.toISOString(),
  };
}

export function paraMeuPlanoDto(p: MeuPlano): MeuPlanoDto {
  return {
    plano: p.plano,
    status: p.status,
    ...paraPrazoDto(p.prazo),
    limites: p.limites,
    funcionalidades: p.funcionalidades,
    renovaSozinho: p.renovaSozinho,
    podeCancelarRenovacao: p.podeCancelarRenovacao,
    renovacaoPausada: p.renovacaoPausada,
    renovacao: p.renovacao && {
      planoId: String(p.renovacao.planoId),
      precoMensalCentavos: p.renovacao.precoMensal,
    },
    uso: p.uso,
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
