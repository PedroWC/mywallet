import type {
  GrupoOrcamento,
  LancamentoDto,
  PadroesLancamentoDto,
  SugestaoEstabelecimentoDto,
} from '@extrato/shared';
import { ErroDeNegocio } from '../../../shared-kernel';
import type { PadroesLancamento } from '../application/consultar-padroes';
import type { LancamentoVisao } from '../domain/lancamento';
import type { SugestaoEstabelecimento } from '../domain/repositorios';

/** `emFaturaFechada` vem do gateway; onde não foi consultado (listagem, alerta), `false`. */
export const paraLancamentoDto = (l: LancamentoVisao & { emFaturaFechada?: boolean }): LancamentoDto => ({
  id: l.id,
  tipo: l.tipo,
  data: l.data,
  competencia: l.competencia.toString(),
  competenciaManual: l.competenciaManual,
  estabelecimento: l.estabelecimento,
  observacao: l.observacao,
  valor: l.valor,
  meioPagamento: { id: l.meioPagamentoId, nome: l.meioNome },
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
  emFaturaFechada: l.emFaturaFechada ?? false,
  recorrenciaId: l.recorrenciaId,
  parcela:
    l.parcelamentoId !== null && l.parcelaNumero !== null && l.parcelaTotal !== null
      ? { parcelamentoId: l.parcelamentoId, numero: l.parcelaNumero, total: l.parcelaTotal }
      : null,
  criadoEm: l.criadoEm.toISOString(),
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
    duplicados: (duplicados as LancamentoVisao[]).map(paraLancamentoDto),
  });
}
