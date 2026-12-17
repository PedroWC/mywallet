import type { ResumoMesDto } from '@extrato/shared';

export interface Disponivel {
  periodo: 'PASSADO' | 'ATUAL' | 'FUTURO';
  valor: number;
  diasRestantes: number | null;
  porDia: number | null;
  usoRenda: number | null;
  mesDecorrido: number | null;
  ritmoAcima: boolean | null;
  projecaoAcimaReceita: boolean;
}

/** Quantidade de dias do mês de `'AAAA-MM'`. */
export function diasNoMes(competencia: string): number {
  const [ano, mes] = competencia.split('-').map(Number);
  return new Date(Date.UTC(ano ?? 0, mes ?? 0, 0)).getUTCDate();
}

/** RN-MES-07: disponível do mês e por dia. `hoje` é `AAAA-MM-DD` (Campo Grande). */
export function calcularDisponivel(r: ResumoMesDto, hoje: string): Disponivel {
  const usoRenda = r.receitas > 0 ? Math.round(((r.despesas + r.aportes) * 100) / r.receitas) : null;
  const projecaoAcimaReceita = r.projecao !== null && r.projecao > r.receitas;
  const comum = { periodo: r.periodo, valor: r.saldo, usoRenda, projecaoAcimaReceita };

  if (r.periodo !== 'ATUAL') {
    return {
      ...comum,
      diasRestantes: null,
      porDia: null,
      mesDecorrido: null,
      ritmoAcima: null,
    };
  }

  const total = diasNoMes(r.competencia);
  const diaDeHoje = Number(hoje.split('-')[2]);
  const diasRestantes = total - diaDeHoje + 1;
  const porDia = r.saldo > 0 ? Math.floor(r.saldo / diasRestantes) : null;
  const ritmoAcima =
    r.gastoPorDia === null ? null : porDia === null ? r.gastoPorDia > 0 : r.gastoPorDia > porDia;

  return {
    ...comum,
    diasRestantes,
    porDia,
    mesDecorrido: Math.round((diaDeHoje * 100) / total),
    ritmoAcima,
  };
}
