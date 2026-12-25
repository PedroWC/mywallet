import type { Centavos, Competencia } from '../../../shared-kernel';
import { type SituacaoOrcamento, situacaoDoUso } from './politica-orcamento';

/** Definição vigente de uma categoria numa competência; `valor` nulo = sem teto (RN-TET-03). */
export type TetoVigente = { categoriaId: number; valor: Centavos | null; desde: Competencia };

export interface RepositorioTetos {
  /** Uma definição por categoria e competência: definir de novo no mesmo mês substitui. */
  definir(categoriaId: number, c: Competencia, valor: Centavos | null): Promise<void>;
  /** Definição vigente de cada categoria em `c`: a de maior competência até ela. */
  vigentesEm(c: Competencia): Promise<TetoVigente[]>;
}

export type TetoAvaliado = {
  categoriaId: number;
  nome: string;
  teto: Centavos;
  consumo: Centavos;
  uso: number | null;
  situacao: SituacaoOrcamento;
};

/**
 * RN-TET-05: situação pelas faixas da RN-ORC-06; consumo negativo vale zero no uso e aparece como é no valor.
 * RN-TET-06: categoria inativa só entra se houve consumo no mês. Maior uso primeiro; empate, por nome.
 */
export function avaliarTetos(
  tetos: readonly { categoriaId: number; nome: string; ativa: boolean; teto: Centavos }[],
  consumo: ReadonlyMap<number, Centavos>,
): TetoAvaliado[] {
  const fracao = (t: TetoAvaliado) => Math.max(0, t.consumo) / t.teto;
  return tetos
    .filter((t) => t.ativa || consumo.has(t.categoriaId))
    .map(({ categoriaId, nome, teto }) => {
      const total = consumo.get(categoriaId) ?? 0;
      return { categoriaId, nome, teto, consumo: total, ...situacaoDoUso(Math.max(0, total), teto) };
    })
    .sort((a, b) => fracao(b) - fracao(a) || a.nome.localeCompare(b.nome, 'pt-BR'));
}
