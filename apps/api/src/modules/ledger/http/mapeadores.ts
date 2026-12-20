import type {
  AbastecimentoDto,
  EstatisticasVeiculoDto,
  GrupoOrcamento,
  LancamentoDto,
  PadroesLancamentoDto,
  ParcelamentoDetalheDto,
  ParcelamentoDto,
  ParcelasAVencerDto,
  PreviaGeracaoDto,
  PreviaParcelamentoDto,
  RecorrenciaDto,
  SugestaoEstabelecimentoDto,
} from '@extrato/shared';
import { ErroDeNegocio } from '../../../shared-kernel';
import type { SaidaEstatisticasVeiculo } from '../application/consultar-estatisticas-veiculo';
import type { PadroesLancamento } from '../application/consultar-padroes';
import type { DetalheParcelamento } from '../application/consultar-parcelamento';
import type { LancamentoDetalhado } from '../application/deps';
import type { ParcelasPorCompetencia } from '../application/parcelas-a-vencer';
import type { SaidaPrevia } from '../application/previa-geracao-fixos';
import type { PlanoParcelamento } from '../application/previa-parcelamento';
import type { AbastecimentoVisao } from '../domain/abastecimento';
import type { ParcelamentoVisao } from '../domain/parcelamento';
import { type RecorrenciaVisao, situacao } from '../domain/recorrencia';
import type { SugestaoEstabelecimento } from '../domain/repositorios';

const paraAbastecimentoDto = (a: AbastecimentoVisao): AbastecimentoDto => ({
  veiculo: { id: a.veiculoId, nome: a.veiculoNome },
  odometroKm: a.odometroKm,
  precoLitro: a.precoLitroMilesimos,
  litros: a.litrosMl,
  combustivel: a.combustivel,
  tanqueCheio: a.tanqueCheio,
});

/** `emFaturaFechada` vem sempre do gateway de fatura fechada (RN-LAN-09). */
export const paraLancamentoDto = (l: LancamentoDetalhado): LancamentoDto => ({
  id: l.id,
  tipo: l.tipo,
  data: l.data,
  competencia: l.competencia.toString(),
  competenciaManual: l.competenciaManual,
  estabelecimento: l.estabelecimento,
  observacao: l.observacao,
  valor: l.valor,
  meioPagamento: l.meioPagamentoId === null ? null : { id: l.meioPagamentoId, nome: l.meioNome ?? '' },
  responsavel: { id: l.responsavelId, nome: l.responsavelNome, titular: l.responsavelTitular },
  categoria:
    l.categoriaId === null
      ? null
      : {
          id: l.categoriaId,
          nome: l.categoriaNome ?? '',
          grupoOrcamento: l.categoriaGrupo as GrupoOrcamento | null,
        },
  pagoComReserva: l.pagoComReserva,
  aConfirmar: l.aConfirmar,
  conferido: l.conferido,
  emFaturaFechada: l.emFaturaFechada,
  recorrenciaId: l.recorrenciaId,
  parcela:
    l.parcelamentoId !== null && l.parcelaNumero !== null && l.parcelaTotal !== null
      ? { parcelamentoId: l.parcelamentoId, numero: l.parcelaNumero, total: l.parcelaTotal }
      : null,
  etiquetas: l.etiquetas.map((e) => ({ id: e.id, nome: e.nome })),
  divisao: l.divisao.map((p) => ({ responsavelId: p.responsavelId, nome: p.nome, valor: p.valor })),
  abastecimento: l.abastecimento === null ? null : paraAbastecimentoDto(l.abastecimento),
  origem: l.origem,
  criadoEm: l.criadoEm.toISOString(),
});

/** O domínio já usa as unidades do contrato (inteiros); só o formato do envelope muda. */
export const paraEstatisticasDto = (e: SaidaEstatisticasVeiculo): EstatisticasVeiculoDto => ({
  veiculo: e.veiculo,
  periodo: e.periodo,
  totais: e.totais,
  serie: e.serie,
  segmentos: e.segmentos,
  abastecimentos: e.abastecimentos.map((i) => ({
    lancamentoId: i.lancamentoId,
    data: i.data,
    odometroKm: i.odometroKm,
    litrosMl: i.litrosMl,
    valor: i.valor,
    combustivel: i.combustivel,
    tanqueCheio: i.tanqueCheio,
    kmDesdeAnterior: i.kmDesdeAnterior,
    kmPorLitroCentesimos: i.kmPorLitroCentesimos,
  })),
});

export const paraSugestaoDto = (s: SugestaoEstabelecimento): SugestaoEstabelecimentoDto => ({
  estabelecimento: s.estabelecimento,
  tipo: s.tipo,
  meioPagamentoId: s.meioPagamentoId,
  responsavelId: s.responsavelId,
  categoriaId: s.categoriaId,
});

export const paraPadroesDto = (p: PadroesLancamento): PadroesLancamentoDto => ({
  meioPagamentoId: p.meioPagamentoId,
  responsavelId: p.responsavelId,
  hoje: p.hoje,
});

/** `POSSIVEL_DUPLICIDADE` leva `duplicados` como `LancamentoDto[]` no problem+json. */
export function erroParaHttp(erro: ErroDeNegocio): ErroDeNegocio {
  const duplicados = erro.detalhes?.duplicados;
  if (!Array.isArray(duplicados)) return erro;
  return new ErroDeNegocio(erro.tipo, erro.code, erro.mensagem, {
    ...erro.detalhes,
    duplicados: (duplicados as LancamentoDetalhado[]).map(paraLancamentoDto),
  });
}

export const paraRecorrenciaDto = (r: RecorrenciaVisao): RecorrenciaDto => ({
  id: r.id,
  descricao: r.descricao,
  estabelecimento: r.estabelecimento,
  tipo: r.tipo,
  valorPadrao: r.valorPadrao,
  valorVariavel: r.valorVariavel,
  diaMes: r.diaMes,
  meioPagamento: r.meioPagamentoId === null ? null : { id: r.meioPagamentoId, nome: r.meioNome ?? '' },
  responsavel: { id: r.responsavelId, nome: r.responsavelNome },
  categoria:
    r.categoriaId === null
      ? null
      : {
          id: r.categoriaId,
          nome: r.categoriaNome ?? '',
          grupoOrcamento: r.categoriaGrupo as GrupoOrcamento | null,
        },
  ativa: r.ativa,
  inicioCompetencia: r.inicioCompetencia.toString(),
  fimCompetencia: r.fimCompetencia === null ? null : r.fimCompetencia.toString(),
  situacao: situacao(r),
});

export const paraPreviaDto = (p: SaidaPrevia): PreviaGeracaoDto => ({
  competencia: p.competencia,
  itens: p.itens.map((i) => ({ ...i })),
});

export const paraParcelamentoDto = (p: ParcelamentoVisao): ParcelamentoDto => ({
  id: p.id,
  estabelecimento: p.estabelecimento,
  valorParcela: p.valorParcela,
  totalParcelas: p.totalParcelas,
  valorTotal: p.valorParcela * p.totalParcelas,
  dataCompra: p.dataCompra,
  primeiraCompetencia: p.primeiraCompetencia.toString(),
  meioPagamento: { id: p.meioPagamentoId, nome: p.meioNome },
  responsavel: { id: p.responsavelId, nome: p.responsavelNome },
  categoria:
    p.categoriaId === null
      ? null
      : {
          id: p.categoriaId,
          nome: p.categoriaNome ?? '',
          grupoOrcamento: p.categoriaGrupo as GrupoOrcamento | null,
        },
  cancelado: p.canceladoEm !== null,
  parcelasRestantes: p.parcelasRestantes,
  valorRestante: p.valorRestante,
});

export const paraParcelamentoDetalheDto = (d: DetalheParcelamento): ParcelamentoDetalheDto => ({
  ...paraParcelamentoDto(d.parcelamento),
  parcelas: d.parcelas.map((l) => paraLancamentoDto(l)),
});

export const paraPreviaParcelamentoDto = (p: PlanoParcelamento): PreviaParcelamentoDto => ({
  primeiraCompetencia: p.parcelamento.primeiraCompetencia.toString(),
  valorTotal: p.parcelamento.valorParcela * p.parcelamento.totalParcelas,
  parcelas: p.parcelas.map((l) => ({
    numero: l.parcelaNumero as number,
    total: p.parcelamento.totalParcelas,
    competencia: l.competencia.toString(),
    data: l.data,
    valor: l.valor,
  })),
});

export const paraAVencerDto = (itens: ParcelasPorCompetencia): ParcelasAVencerDto => ({
  itens: itens.map((i) => ({
    competencia: i.competencia.toString(),
    quantidade: i.quantidade,
    total: i.total,
  })),
});
