import type { MesReservaDto, ReservaDto } from '@extrato/shared';

const MESES = [
  '2026-01',
  '2026-02',
  '2026-03',
  '2026-04',
  '2026-05',
  '2026-06',
  '2026-07',
  '2026-08',
  '2026-09',
  '2026-10',
  '2026-11',
  '2026-12',
] as const;

export function mesReserva(competencia: string, extra: Partial<MesReservaDto> = {}): MesReservaDto {
  return { competencia, aportes: 0, retiradas: 0, saldoAcumulado: 0, meta: null, ...extra };
}

/** 12 meses até dez/2026; os meses citados em `porMes` recebem os valores. */
export function reserva(
  extra: Partial<ReservaDto> = {},
  porMes: Record<string, Partial<MesReservaDto>> = {},
): ReservaDto {
  return {
    saldo: 60000,
    hoje: '2026-12-07',
    metaVigente: null,
    evolucao: MESES.map((c) => mesReserva(c, porMes[c])),
    ...extra,
  };
}
