import { type Centavos, diasEntre } from '../../../../shared-kernel';
import { similaridade } from '../descricao';
import type { CategoriaItem } from '../fatura';

/** Contratos de `docs/06` §6, acrescidos do que o casamento precisa. */
export interface ContextoCasamento {
  readonly toleranciaDias: number;
  readonly similaridadeMinima: number;
}

/** Item da fatura para o casamento. `valor` COM SINAL (crédito negativo, RN-FAT-03). */
export interface ItemFatura {
  readonly id: number;
  readonly data: string;
  readonly descricao: string;
  readonly valor: Centavos;
  readonly parcelaNumero: number | null;
  readonly parcelaTotal: number | null;
  readonly categoriaItem: CategoriaItem;
  readonly descricaoNormalizada: string;
}

/** Lançamento do cartão na competência (RN-FAT-04). `valor` sempre positivo. */
export interface LancamentoCandidato {
  readonly id: number;
  readonly data: string;
  readonly estabelecimento: string;
  readonly valor: Centavos;
  readonly tipo: 'DESPESA' | 'ESTORNO';
  readonly parcelamentoId: number | null;
  readonly parcelaNumero: number | null;
  readonly parcelaTotal: number | null;
}

export interface Casamento {
  readonly lancamentoId: number;
  readonly status: 'CONFERIDO' | 'PROVAVEL' | 'DIVERGENTE';
  readonly pontuacao: number;
}

/**
 * Strategy de `docs/06` §6. Uma regra que implemente só `tentar` funciona: o `conferir` a chama com um
 * candidato por vez (e só com candidatos de tipo compatível) e aceita o casamento se ela devolver esse
 * candidato. Regras com `classificar` (`RegraClassificadora`) evitam reavaliar o par.
 */
export interface RegraDeCasamento {
  readonly nome: string;
  readonly prioridade: number;
  tentar(
    item: ItemFatura,
    candidatos: readonly LancamentoCandidato[],
    contexto: ContextoCasamento,
  ): Casamento | null;
}

/** RN-FAT-06: limite superior de dias da regra provável. */
const DIAS_MAXIMOS_PROVAVEL = 10;

/**
 * RN-FAT-13, RN-LAN-01/02: o tipo do lançamento correspondente sai do SINAL do item, não da categoria
 * (crédito → ESTORNO; débito → DESPESA). Vale também para itens gravados antes da categorização por
 * sinal (ex.: ANUIDADE com valor negativo).
 */
export function tipoDoItem(valorItem: Centavos): LancamentoCandidato['tipo'] {
  return valorItem < 0 ? 'ESTORNO' : 'DESPESA';
}

/** RN-FAT-13: crédito do PDF só casa com lançamento ESTORNO; débito, com DESPESA. */
export function tipoCompativel(valorItem: Centavos, tipo: LancamentoCandidato['tipo']): boolean {
  return tipoDoItem(valorItem) === tipo;
}

/** Compara o item (com sinal) com o lançamento (positivo) pelo valor absoluto. */
export function mesmoValor(valorItem: Centavos, valorLancamento: Centavos): boolean {
  return Math.abs(valorItem) === valorLancamento;
}

export function distanciaDias(item: ItemFatura, c: LancamentoCandidato): number {
  return Math.abs(diasEntre(item.data, c.data));
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/** `docs/06` §7: `0,6·valor + 0,25·data + 0,15·descrição`, só para desempate. */
export function pontuacao(
  item: ItemFatura,
  c: LancamentoCandidato,
  sdesc: number = similaridade(item.descricao, c.estabelecimento),
): number {
  const absItem = Math.abs(item.valor);
  const sv = mesmoValor(item.valor, c.valor)
    ? 1
    : absItem === 0
      ? 0
      : Math.max(0, 1 - Math.abs(absItem - c.valor) / absItem);
  const sd = Math.max(0, 1 - distanciaDias(item, c) / DIAS_MAXIMOS_PROVAVEL);
  return round2(100 * (0.6 * sv + 0.25 * sd + 0.15 * sdesc));
}

/** Medidas de um par item × candidato, calculadas uma vez (a similaridade é o passo caro). */
export interface Avaliacao {
  readonly candidato: LancamentoCandidato;
  readonly dias: number;
  readonly similaridade: number;
  readonly pontuacao: number;
}

export function avaliar(item: ItemFatura, c: LancamentoCandidato): Avaliacao {
  const sim = similaridade(item.descricao, c.estabelecimento);
  return {
    candidato: c,
    dias: distanciaDias(item, c),
    similaridade: sim,
    pontuacao: pontuacao(item, c, sim),
  };
}

/** Desempate de RN-FAT-09: menor diferença de dias, maior similaridade, maior pontuação, menor id do candidato. */
export function compararAvaliacoes(a: Avaliacao, b: Avaliacao): number {
  return (
    a.dias - b.dias ||
    b.similaridade - a.similaridade ||
    b.pontuacao - a.pontuacao ||
    a.candidato.id - b.candidato.id
  );
}

/** Regra que classifica um par já avaliado; permite ao `conferir` avaliar cada par uma só vez. */
export interface RegraClassificadora extends RegraDeCasamento {
  classificar(item: ItemFatura, a: Avaliacao, ctx: ContextoCasamento): Casamento['status'] | null;
}

abstract class RegraBase implements RegraClassificadora {
  abstract readonly nome: string;
  abstract readonly prioridade: number;

  /** Status do casamento se o candidato atende a regra; `null` se não atende. */
  abstract classificar(item: ItemFatura, a: Avaliacao, ctx: ContextoCasamento): Casamento['status'] | null;

  tentar(
    item: ItemFatura,
    candidatos: readonly LancamentoCandidato[],
    ctx: ContextoCasamento,
  ): Casamento | null {
    let melhor: { a: Avaliacao; status: Casamento['status'] } | null = null;
    for (const c of candidatos) {
      if (!tipoCompativel(item.valor, c.tipo)) continue;
      const a = avaliar(item, c);
      const status = this.classificar(item, a, ctx);
      if (status && (!melhor || compararAvaliacoes(a, melhor.a) < 0)) melhor = { a, status };
    }
    return melhor
      ? { lancamentoId: melhor.a.candidato.id, status: melhor.status, pontuacao: melhor.a.pontuacao }
      : null;
  }
}

/** RN-FAT-05, regra A: valor igual e data dentro da tolerância. */
export class RegraExata extends RegraBase {
  readonly nome = 'exata';
  readonly prioridade = 1;
  classificar(item: ItemFatura, a: Avaliacao, ctx: ContextoCasamento) {
    return mesmoValor(item.valor, a.candidato.valor) && a.dias <= ctx.toleranciaDias ? 'CONFERIDO' : null;
  }
}

/** RN-FAT-08: parcela n/N do parcelamento de mesma descrição, sem olhar a data. */
export class RegraParcela extends RegraBase {
  readonly nome = 'parcela';
  readonly prioridade = 2;
  classificar(item: ItemFatura, a: Avaliacao, ctx: ContextoCasamento) {
    const c = a.candidato;
    if (item.parcelaNumero === null || item.parcelaTotal === null) return null;
    if (c.parcelaNumero !== item.parcelaNumero || c.parcelaTotal !== item.parcelaTotal) return null;
    if (a.similaridade < ctx.similaridadeMinima) return null;
    return mesmoValor(item.valor, c.valor) ? 'CONFERIDO' : 'DIVERGENTE';
  }
}

/** RN-FAT-06, regra B: valor igual, data além da tolerância e até 10 dias. */
export class RegraProvavel extends RegraBase {
  readonly nome = 'provavel';
  readonly prioridade = 3;
  classificar(item: ItemFatura, a: Avaliacao, ctx: ContextoCasamento) {
    return mesmoValor(item.valor, a.candidato.valor) &&
      a.dias > ctx.toleranciaDias &&
      a.dias <= DIAS_MAXIMOS_PROVAVEL
      ? 'PROVAVEL'
      : null;
  }
}

/** RN-FAT-07, regra C: data na tolerância, descrição parecida e valor diferente. */
export class RegraDivergente extends RegraBase {
  readonly nome = 'divergente';
  readonly prioridade = 4;
  classificar(item: ItemFatura, a: Avaliacao, ctx: ContextoCasamento) {
    return !mesmoValor(item.valor, a.candidato.valor) &&
      a.dias <= ctx.toleranciaDias &&
      a.similaridade >= ctx.similaridadeMinima
      ? 'DIVERGENTE'
      : null;
  }
}

/** Ordem de avaliação de RN-FAT-09: A, parcelas, B, C. */
export const REGRAS_PADRAO: readonly RegraDeCasamento[] = [
  new RegraExata(),
  new RegraParcela(),
  new RegraProvavel(),
  new RegraDivergente(),
];
