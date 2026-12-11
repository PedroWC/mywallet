import type { CategoriaItem } from '../fatura';
import type { ContextoCasamento, ItemFatura, LancamentoCandidato } from './regras';

export const CTX: ContextoCasamento = { toleranciaDias: 2, similaridadeMinima: 0.7 };

export function item(
  id: number,
  data: string,
  descricao: string,
  valor: number,
  extra: Partial<ItemFatura> = {},
): ItemFatura {
  const categoriaItem: CategoriaItem = extra.categoriaItem ?? (valor < 0 ? 'ESTORNO' : 'COMPRA');
  return {
    id,
    data,
    descricao,
    descricaoNormalizada: descricao.toLowerCase(),
    valor,
    parcelaNumero: null,
    parcelaTotal: null,
    ...extra,
    categoriaItem,
  };
}

export function cand(
  id: number,
  data: string,
  estabelecimento: string,
  valor: number,
  extra: Partial<LancamentoCandidato> = {},
): LancamentoCandidato {
  return {
    id,
    data,
    estabelecimento,
    valor,
    tipo: 'DESPESA',
    parcelamentoId: null,
    parcelaNumero: null,
    parcelaTotal: null,
    ...extra,
  };
}
