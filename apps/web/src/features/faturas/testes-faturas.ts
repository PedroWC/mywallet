import type { ConferenciaDto, FaturaResumoDto } from '@extrato/shared';

export function faturaResumo(extra: Partial<FaturaResumoDto> = {}): FaturaResumoDto {
  return {
    id: 9,
    meioPagamento: { id: 3, nome: 'C6 crédito' },
    competencia: '2026-12',
    status: 'EM_CONFERENCIA',
    totalFatura: 150000,
    totalLancado: 148000,
    diferenca: 2000,
    pendencias: 2,
    importadaEm: '2026-12-10T12:00:00Z',
    fechadaEm: null,
    ...extra,
  };
}

export function conferencia(extra: Partial<ConferenciaDto> = {}): ConferenciaDto {
  return {
    fatura: {
      ...faturaResumo(),
      dataFechamento: '2026-12-10',
      dataVencimento: '2026-12-17',
      diferencaExtracao: 0,
      notaFechamento: null,
    },
    contagem: {
      PENDENTE: 0,
      CONFERIDO: 0,
      PROVAVEL: 0,
      DIVERGENTE: 0,
      SO_NA_FATURA: 0,
      DUPLICADO: 0,
      IGNORADO: 0,
    },
    itens: [],
    naoApareceram: [],
    ...extra,
  };
}
