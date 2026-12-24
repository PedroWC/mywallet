import type {
  CobrancaAdminDto,
  CobrancaDto,
  ConfiguracaoCobrancaDto,
  CupomDto,
  PaginaDeCobrancasDto,
  PlanosPublicosDto,
} from '@extrato/shared';
import { isoOuNulo } from '../../../infra/postgres/linhas';
import type { PlanosPublicos, SituacaoDaCobranca } from '../application/configurar-cobranca';
import type { PaginaDeCobrancas } from '../application/listar-cobrancas';
import type { Cobranca, Cupom } from '../domain/cobranca';
import type { CobrancaComUsuario } from '../domain/repositorios';

export function paraCobrancaDto(c: Cobranca, agora: Date): CobrancaDto {
  const aindaPaga = c.status === 'PENDENTE' && c.expiraEm !== null && c.expiraEm > agora;
  return {
    id: String(c.id),
    plano: c.planoNome,
    meio: c.meio,
    // Vencida há pouco e ainda não varrida: para quem lê, já expirou.
    status: c.status === 'PENDENTE' && c.meio === 'PIX' && !aindaPaga ? 'EXPIRADA' : c.status,
    valorCentavos: c.valor,
    criadoEm: c.criadoEm.toISOString(),
    pagoEm: isoOuNulo(c.pagoEm),
    periodoInicio: c.status === 'PAGA' ? isoOuNulo(c.periodoInicio) : null,
    periodoFim: c.status === 'PAGA' ? isoOuNulo(c.periodoFim) : null,
    link: aindaPaga ? c.link : null,
  };
}

export const paraCobrancaAdminDto = (c: CobrancaComUsuario, agora: Date): CobrancaAdminDto => ({
  ...paraCobrancaDto(c, agora),
  // O link é de quem paga; o admin não precisa dele.
  link: null,
  usuario: c.usuarioId === null ? null : { id: String(c.usuarioId), nome: c.usuarioNome ?? '' },
  observacao: c.observacao,
  divergencia: c.divergencia,
});

export const paraPaginaDto = <T>(
  p: PaginaDeCobrancas,
  item: (c: CobrancaComUsuario) => T,
): PaginaDeCobrancasDto<T> => ({
  itens: p.itens.map(item),
  proximo: p.proximo === null ? null : String(p.proximo),
});

export const paraConfiguracaoDto = (s: SituacaoDaCobranca): ConfiguracaoCobrancaDto => ({
  vendaAtiva: s.vendaAtiva,
  vendaEfetiva: s.vendaEfetiva,
  diasTeste: s.diasTeste,
  planoTesteId: s.planoTesteId === null ? null : String(s.planoTesteId),
  diasCarencia: s.diasCarencia,
  faltas: s.faltas,
  atualizadoEm: s.atualizadoEm.toISOString(),
});

export const paraCupomDto = (c: Cupom): CupomDto => ({
  id: String(c.id),
  codigo: c.codigo,
  dias: c.dias,
  validoAte: isoOuNulo(c.validoAte),
  maxUsos: c.maxUsos,
  usos: c.usos,
  ativo: c.ativo,
});

export const paraPlanosPublicosDto = (p: PlanosPublicos): PlanosPublicosDto => ({
  vendaAtiva: p.vendaAtiva,
  diasTeste: p.diasTeste,
  planos: p.planos.map((x) => ({
    id: String(x.id),
    nome: x.nome,
    precoMensalCentavos: x.padrao ? null : x.precoMensal,
    limites: x.limites,
    funcionalidades: x.funcionalidades,
  })),
  fornecedor: p.fornecedor,
});
