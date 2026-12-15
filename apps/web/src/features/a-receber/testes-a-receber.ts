import type { ExtratoResponsavelDto, SaldoResponsavelDto } from '@extrato/shared';

export function saldo(extra: Partial<SaldoResponsavelDto> = {}): SaldoResponsavelDto {
  return {
    responsavel: { id: 4, nome: 'Mãe', ativo: true },
    saldo: 8290,
    situacao: 'DEVE_A_VOCE',
    ...extra,
  };
}

export function extrato(extra: Partial<ExtratoResponsavelDto> = {}): ExtratoResponsavelDto {
  return {
    responsavel: { id: 4, nome: 'Mãe', ativo: true },
    saldo: 8290,
    situacao: 'DEVE_A_VOCE',
    movimentos: [
      {
        origem: 'LANCAMENTO',
        id: 31,
        data: '2026-12-10',
        descricao: 'Presente pai',
        tipo: 'DESPESA',
        valor: 35000,
        parcela: { numero: 2, total: 4 },
      },
      {
        origem: 'ACERTO',
        id: 9,
        data: '2026-12-05',
        descricao: null,
        sentido: 'RECEBIDO',
        valor: 26710,
      },
      {
        origem: 'LANCAMENTO',
        id: 30,
        data: '2026-12-01',
        descricao: 'Mercado',
        tipo: 'DESPESA',
        valor: 10000,
        parcela: null,
      },
    ],
    truncado: false,
    ...extra,
  };
}
