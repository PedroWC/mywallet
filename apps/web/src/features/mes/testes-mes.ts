import type { ResumoMesDto } from '@extrato/shared';

/** Resumo COMPLETO (todos os campos do DTO), modo 50/30/20 desligado. */
export function resumoMes(extra: Partial<ResumoMesDto> = {}): ResumoMesDto {
  return {
    competencia: '2026-12',
    periodo: 'ATUAL',
    receitas: 680250,
    despesas: 250000,
    fixos: 120000,
    variaveis: 130000,
    aportes: 50000,
    saldo: 380250,
    gastoDiario: [],
    gastoPorDia: 9440,
    projecao: 442640,
    porMeio: [
      { id: 3, nome: 'C6 crédito', tipo: 'CREDITO', total: 94906 },
      { id: 2, nome: 'Conta própria (Pix/débito)', tipo: 'DEBITO', total: 155094 },
    ],
    porResponsavel: [
      { id: 1, nome: 'Eu', titular: true, total: 200000 },
      { id: 4, nome: 'Mãe', titular: false, total: 50000 },
    ],
    porCategoria: [
      { id: 7, nome: 'Mercado', total: 120000 },
      { id: null, nome: null, total: 130000 },
    ],
    aReceber: 0,
    fixosPendentes: 0,
    pendentesClassificacao: 0,
    orcamento: null,
    metaReserva: null,
    tetos: null,
    ...extra,
  };
}
