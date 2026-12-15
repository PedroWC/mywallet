import type { ResumoMesDto } from '@extrato/shared';

/** Mês sem nenhum lançamento: sem receitas, despesas, aportes nem consumo por meio (S-04 e RF-MES-07). */
export const mesVazio = (r: ResumoMesDto): boolean =>
  r.receitas === 0 && r.despesas === 0 && r.aportes === 0 && r.porMeio.length === 0;
