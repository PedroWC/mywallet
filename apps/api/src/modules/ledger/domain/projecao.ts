import type { Centavos, Competencia } from '../../../shared-kernel';
import { cobre, type Recorrencia } from './recorrencia';

export type ParcelasDoMes = { competencia: Competencia; quantidade: number; total: Centavos };

export type MesProjetado = {
  competencia: string;
  parcelas: Centavos;
  fixosDespesa: Centavos;
  fixosReceita: Centavos;
  /** Parcelas + fixos de despesa: o que já está tomado do mês. */
  comprometido: Centavos;
  /** Receita fixa − comprometido; negativa quando o comprometido passa da receita fixa. */
  sobra: Centavos;
};

export type EntradaProjecao = {
  atual: Competencia;
  meses: number;
  parcelas: readonly ParcelasDoMes[];
  recorrencias: readonly Recorrencia[];
  /** Último valor lançado de cada recorrência de valor variável. */
  ultimosValores: ReadonlyMap<number, Centavos>;
};

/**
 * #2: estimativa dos próximos meses, da competência atual (inclusive) em diante.
 * Parcelas vêm dos lançamentos já gravados; fixos, das recorrências que cobrem o mês (RN-REC-01).
 * Valor variável usa o último valor lançado e, sem histórico, o padrão (como a prévia de geração).
 */
export function projetarMeses(e: EntradaProjecao): MesProjetado[] {
  const parcelasPorMes = new Map(e.parcelas.map((p) => [p.competencia.toString(), p.total]));
  const valorDe = (r: Recorrencia): Centavos =>
    r.valorVariavel ? (e.ultimosValores.get(r.id) ?? r.valorPadrao) : r.valorPadrao;
  return Array.from({ length: e.meses }, (_, i) => {
    const comp = e.atual.adicionarMeses(i);
    let fixosDespesa = 0;
    let fixosReceita = 0;
    for (const r of e.recorrencias) {
      if (!cobre(r, comp)) continue;
      if (r.tipo === 'DESPESA') fixosDespesa += valorDe(r);
      else if (r.tipo === 'RECEITA') fixosReceita += valorDe(r);
    }
    const parcelas = parcelasPorMes.get(comp.toString()) ?? 0;
    const comprometido = parcelas + fixosDespesa;
    return {
      competencia: comp.toString(),
      parcelas,
      fixosDespesa,
      fixosReceita,
      comprometido,
      sobra: fixosReceita - comprometido,
    };
  });
}
