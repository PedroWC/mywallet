import type { Centavos, ReservaDto } from '@extrato/shared';

/**
 * T2-O3 F7 (CA-19): quanto falta aportar no mês atual para chegar à meta (RN-RES-06). `null` quando não há
 * meta no mês ou ela já foi atingida; o botão "Completar meta" só aparece nesses casos.
 */
export function faltaParaMeta(reserva: ReservaDto | undefined): Centavos | null {
  const mes = reserva?.evolucao.at(-1);
  if (!mes || mes.meta === null) return null;
  const falta = mes.meta - mes.aportes;
  return falta > 0 ? falta : null;
}
