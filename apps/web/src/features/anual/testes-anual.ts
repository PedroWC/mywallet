import type { CategoriasAnuaisDto, RelatorioAnualDto } from '@extrato/shared';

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

export function categoriasDoAno(extra: Partial<CategoriasAnuaisDto> = {}): CategoriasAnuaisDto {
  const mes = (...v: number[]) => [...v, ...new Array<number>(12 - v.length).fill(0)];
  return {
    ano: 2026,
    categorias: [
      { id: 1, nome: 'Mercado', meses: mes(10000, 15000), total: 25000, variacaoPercentual: 50 },
      { id: 2, nome: 'Lazer', meses: mes(0, 8000), total: 8000, variacaoPercentual: null },
    ],
    semCategoria: {
      id: null,
      nome: 'Sem categoria',
      meses: mes(0, 999),
      total: 999,
      variacaoPercentual: null,
    },
    totaisPorMes: mes(10000, 23999),
    ...extra,
  };
}
