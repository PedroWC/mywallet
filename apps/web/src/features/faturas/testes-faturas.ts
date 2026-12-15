import type { ConferenciaDto, FaturaResumoDto, ItemFaturaDto, LancamentoNaFaturaDto } from '@extrato/shared';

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

export function lancamentoNaFatura(extra: Partial<LancamentoNaFaturaDto> = {}): LancamentoNaFaturaDto {
  return {
    id: 40,
    data: '2026-12-09',
    estabelecimento: 'Drogaria',
    valor: 750,
    tipo: 'DESPESA',
    responsavel: { id: 1, nome: 'Eu' },
    parcela: null,
    conferido: false,
    ...extra,
  };
}

export function itemFatura(extra: Partial<ItemFaturaDto> = {}): ItemFaturaDto {
  return {
    id: 1,
    ordem: 1,
    data: '2026-12-07',
    descricao: 'COMPER',
    valor: 4590,
    parcela: null,
    categoria: 'COMPRA',
    status: 'CONFERIDO',
    decisaoUsuario: false,
    nota: null,
    lancamento: null,
    diferencaValor: null,
    diferencaDias: null,
    ...extra,
  };
}

/** Conferência com a contagem calculada a partir dos itens. */
export function conferenciaComItens(
  itens: ItemFaturaDto[],
  extra: Partial<ConferenciaDto> = {},
  fatura: Partial<ConferenciaDto['fatura']> = {},
): ConferenciaDto {
  const base = conferencia();
  const contagem = { ...base.contagem };
  for (const i of itens) contagem[i.status] += 1;
  return {
    ...base,
    fatura: { ...base.fatura, ...fatura },
    contagem,
    itens,
    ...extra,
  };
}
