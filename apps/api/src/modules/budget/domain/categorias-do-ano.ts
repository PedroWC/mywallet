import type { Centavos } from '../../../shared-kernel';

/** Consumo (DESPESA − ESTORNO) de uma categoria num mês, como no resumo do mês (RN-RES-03). */
export type LinhaCategoriaMes = {
  categoriaId: number | null;
  nome: string | null;
  /** 1 a 12. */
  mes: number;
  total: Centavos;
};

export type CategoriaAnual = {
  id: number | null;
  nome: string;
  /** 12 posições, janeiro a dezembro. */
  meses: Centavos[];
  total: Centavos;
  variacaoPercentual: number | null;
};

export type CategoriasDoAno = {
  ano: number;
  categorias: CategoriaAnual[];
  semCategoria: CategoriaAnual;
  totaisPorMes: Centavos[];
};

/** Último mês com valor positivo contra o imediatamente anterior; `null` sem base de comparação. */
export function variacaoPercentual(meses: readonly Centavos[]): number | null {
  let ultimo = -1;
  for (let i = meses.length - 1; i >= 0; i--) {
    if ((meses[i] ?? 0) > 0) {
      ultimo = i;
      break;
    }
  }
  if (ultimo <= 0) return null;
  const anterior = meses[ultimo - 1] ?? 0;
  if (anterior <= 0) return null;
  return Math.round((((meses[ultimo] ?? 0) - anterior) * 100) / anterior);
}

const vazio = (): Centavos[] => new Array<Centavos>(12).fill(0);

/** Matriz categoria × mês do relatório anual (#3). Soma em centavos inteiros (ADR-03). */
export function montarCategoriasDoAno(ano: number, linhas: readonly LinhaCategoriaMes[]): CategoriasDoAno {
  const porId = new Map<number, CategoriaAnual>();
  const sem: CategoriaAnual = {
    id: null,
    nome: 'Sem categoria',
    meses: vazio(),
    total: 0,
    variacaoPercentual: null,
  };
  const totaisPorMes = vazio();
  for (const l of linhas) {
    const i = l.mes - 1;
    let alvo = sem;
    if (l.categoriaId !== null) {
      let c = porId.get(l.categoriaId);
      if (c === undefined) {
        c = {
          id: l.categoriaId,
          nome: l.nome ?? '',
          meses: vazio(),
          total: 0,
          variacaoPercentual: null,
        };
        porId.set(l.categoriaId, c);
      }
      alvo = c;
    }
    alvo.meses[i] = (alvo.meses[i] ?? 0) + l.total;
    alvo.total += l.total;
    totaisPorMes[i] = (totaisPorMes[i] ?? 0) + l.total;
  }
  const categorias = [...porId.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
  for (const c of [...categorias, sem]) c.variacaoPercentual = variacaoPercentual(c.meses);
  return { ano, categorias, semCategoria: sem, totaisPorMes };
}
