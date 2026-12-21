import type { LancamentoDto } from '@extrato/shared';

export interface DiaDeLancamentos {
  /** `AAAA-MM-DD`. */
  data: string;
  itens: LancamentoDto[];
  /** Saídas − entradas do dia, em centavos: a mesma regra do "Total do filtro" (`totais.liquido` da API). */
  liquido: number;
}

/** Saídas (despesa e aporte à reserva) menos entradas (receita e estorno); inteiros, sem ponto flutuante. */
export function liquidoDe(itens: Pick<LancamentoDto, 'tipo' | 'valor'>[]): number {
  let total = 0;
  for (const l of itens) {
    total += l.tipo === 'DESPESA' || l.tipo === 'APORTE_RESERVA' ? l.valor : -l.valor;
  }
  return total;
}

/** UX-08 (CA-D01): agrupa por dia mantendo a ordem em que a API devolveu; cada dia traz o seu líquido. */
export function agruparPorDia(itens: LancamentoDto[]): DiaDeLancamentos[] {
  const dias = new Map<string, LancamentoDto[]>();
  for (const l of itens) {
    const doDia = dias.get(l.data);
    if (doDia) doDia.push(l);
    else dias.set(l.data, [l]);
  }
  return [...dias].map(([data, doDia]) => ({ data, itens: doDia, liquido: liquidoDe(doDia) }));
}

/** "segunda-feira, 07/12", sem depender do fuso do aparelho. */
export function rotuloDoDia(data: string): string {
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  const semana = new Date(Date.UTC(a, m - 1, d)).toLocaleDateString('pt-BR', {
    weekday: 'long',
    timeZone: 'UTC',
  });
  return `${semana}, ${data.slice(8, 10)}/${data.slice(5, 7)}`;
}
