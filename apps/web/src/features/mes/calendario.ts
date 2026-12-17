import type { ResumoMesDto } from '@extrato/shared';
import { diasNoMes } from './disponivel';

export type SituacaoDia = 'dentro' | 'acima' | 'gasto' | 'sem-gasto' | 'futuro';
export interface DiaDoMes {
  dia: number;
  situacao: SituacaoDia;
  total: number;
}

/** RN-MES-08: ⌊(receitas − aportes − fixos) ÷ dias do mês⌋, mínimo 0; sem receita, `null`. */
export function limiteDiario(r: ResumoMesDto): number | null {
  if (r.receitas <= 0) return null;
  const base = r.receitas - r.aportes - r.fixos;
  return Math.max(0, Math.floor(base / diasNoMes(r.competencia)));
}

/** RN-MES-08: situação de cada dia do mês. `hoje` é `AAAA-MM-DD`. */
export function diasDoCalendario(r: ResumoMesDto, hoje: string): DiaDoMes[] {
  const limite = limiteDiario(r);
  const diaDeHoje = Number(hoje.split('-')[2]);
  const gasto = new Map(r.gastoDiario.map((g) => [g.dia, g.total]));
  return Array.from({ length: diasNoMes(r.competencia) }, (_, i) => {
    const dia = i + 1;
    const total = gasto.get(dia) ?? 0;
    let situacao: SituacaoDia;
    if (r.periodo === 'FUTURO' || (r.periodo === 'ATUAL' && dia > diaDeHoje)) situacao = 'futuro';
    else if (total <= 0) situacao = 'sem-gasto';
    else if (limite === null) situacao = 'gasto';
    else situacao = total > limite ? 'acima' : 'dentro';
    return { dia, situacao, total };
  });
}
