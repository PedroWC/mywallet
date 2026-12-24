import type {
  CategoriaDto,
  MeioPagamentoDto,
  PreferenciasDto,
  ResponsavelDto,
  VeiculoDto,
} from '@extrato/shared';
import type { Categoria } from '../domain/categoria';
import type { MeioPagamento } from '../domain/meio-pagamento';
import type { Preferencias } from '../domain/parametros';
import type { Responsavel } from '../domain/responsavel';
import type { Veiculo } from '../domain/veiculo';

// Atribuições tipadas: o compilador acusa divergência entre o domínio e o contrato.
export const paraMeioDto = (m: MeioPagamento): MeioPagamentoDto => ({
  id: m.id,
  nome: m.nome,
  tipo: m.tipo,
  diaFechamento: m.diaFechamento,
  diaVencimento: m.diaVencimento,
  emissor: m.emissor,
  ativo: m.ativo,
});

export const paraResponsavelDto = (r: Responsavel): ResponsavelDto => ({
  id: r.id,
  nome: r.nome,
  titular: r.titular,
  ativo: r.ativo,
});

export const paraVeiculoDto = (v: Veiculo): VeiculoDto => ({
  id: v.id,
  nome: v.nome,
  combustivelPadrao: v.combustivelPadrao,
  ativo: v.ativo,
});

export const paraCategoriaDto = (c: Categoria): CategoriaDto => ({
  id: c.id,
  nome: c.nome,
  grupoOrcamento: c.grupoOrcamento,
  combustivel: c.combustivel,
  ativo: c.ativo,
});

export const paraPreferenciasDto = (p: Preferencias, lembretesDisponiveis: boolean): PreferenciasDto => ({
  toleranciaDias: p.toleranciaDias,
  fuso: p.fuso,
  modoOrcamento: p.modoOrcamento,
  incluirTerceirosNoSaldo: p.incluirTerceirosNoSaldo,
  usarLlm: p.usarLlm,
  convencaoCompetencia: p.convencaoCompetencia,
  tetoPorCategoria: p.tetoPorCategoria,
  pctNecessidades: p.pctNecessidades,
  pctDesejos: p.pctDesejos,
  pctPoupanca: p.pctPoupanca,
  lembrarFaturas: p.lembrarFaturas,
  lembrarFixos: p.lembrarFixos,
  lembretesDisponiveis,
});
