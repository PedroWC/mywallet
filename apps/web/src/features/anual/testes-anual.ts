import type { RelatorioAnualDto } from '@extrato/shared';

export function relatorio(extra: Partial<RelatorioAnualDto> = {}): RelatorioAnualDto {
  const meses = Array.from({ length: 12 }, (_, i) => ({
    competencia: `2026-${String(i + 1).padStart(2, '0')}`,
    receitas: 0,
    despesas: 0,
    aportes: 0,
    retiradasReserva: 0,
    saldo: 0,
    metaReserva: null as number | null,
  }));
  meses[11] = {
    competencia: '2026-12',
    receitas: 680250,
    despesas: 300000,
    aportes: 12340,
    retiradasReserva: 0,
    saldo: 367910,
    metaReserva: null,
  };
  return {
    ano: 2026,
    meses,
    totais: {
      receitas: 680250,
      despesas: 300000,
      aportes: 12340,
      retiradasReserva: 0,
      saldo: 367910,
      metaReserva: null,
    },
    ...extra,
  };
}
