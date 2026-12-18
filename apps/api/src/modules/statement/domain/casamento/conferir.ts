import { DESCRICAO_NORMALIZADA_PADRAO } from '../descricao';
import type { StatusItem } from '../fatura';
import {
  type Avaliacao,
  avaliar,
  type Casamento,
  type ContextoCasamento,
  compararAvaliacoes,
  type ItemFatura,
  type LancamentoCandidato,
  REGRAS_PADRAO,
  type RegraClassificadora,
  type RegraDeCasamento,
  tipoCompativel,
} from './regras';

export interface ResultadoCasamento {
  status: StatusItem;
  lancamentoId: number | null;
  pontuacao: number | null;
}

const SEM_VINCULO = (status: StatusItem): ResultadoCasamento => ({
  status,
  lancamentoId: null,
  pontuacao: null,
});

interface Par {
  readonly item: ItemFatura;
  readonly aval: Avaliacao;
}

/** Usa `classificar` quando a regra o oferece; senão cai no contrato `tentar` com um só candidato. */
function classificar(regra: RegraDeCasamento, par: Par, ctx: ContextoCasamento): Casamento | null {
  const c = par.aval.candidato;
  if ('classificar' in regra) {
    const status = (regra as RegraClassificadora).classificar(par.item, par.aval, ctx);
    return status ? { lancamentoId: c.id, status, pontuacao: par.aval.pontuacao } : null;
  }
  const casamento = regra.tentar(par.item, [c], ctx);
  return casamento?.lancamentoId === c.id ? casamento : null;
}

const porId = <T extends { id: number }>(a: T, b: T) => a.id - b.id;

/** RN-FAT-10: mesma data, descrição normalizada, valor e parcela n/N. */
function chaveDuplicado(i: ItemFatura): string {
  // Itens só de símbolos compartilham o rótulo gravado: a descrição original os distingue (M-02).
  const descricao =
    i.descricaoNormalizada === DESCRICAO_NORMALIZADA_PADRAO
      ? `${i.descricaoNormalizada}:${i.descricao}`
      : i.descricaoNormalizada;
  return `${i.data}|${descricao}|${i.valor}|${i.parcelaNumero ?? ''}/${i.parcelaTotal ?? ''}`;
}

/**
 * Algoritmo de `docs/06` §7. O chamador passa só itens sem decisão do usuário e só candidatos
 * livres (RN-FAT-04). Determinístico: o resultado não depende da ordem das listas.
 *
 * Dentro de cada regra, os pares aceitos são ordenados pelo desempate de RN-FAT-09 (menor
 * diferença de dias, maior similaridade, maior pontuação, menor id do candidato, menor id do item)
 * e ligados de forma gulosa, um para um. Custo O(N·M·log(N·M)).
 *
 * `ocupantes`: itens da mesma fatura que ficam fora do casamento (decididos pelo usuário ou, no
 * DESFAZER, os demais). RN-FAT-10: o duplicado é o de maior id; um ocupante de id menor com a mesma
 * chave faz o item aberto continuar DUPLICADO (reprocessar e desfazer mantêm o duplicado).
 */
export function conferir(
  itens: readonly ItemFatura[],
  candidatos: readonly LancamentoCandidato[],
  ctx: ContextoCasamento,
  regras: readonly RegraDeCasamento[] = REGRAS_PADRAO,
  ocupantes: readonly ItemFatura[] = [],
): Map<number, ResultadoCasamento> {
  const ordenados = [...itens].sort(porId);
  const resultado = new Map<number, ResultadoCasamento>();
  const restantes: ItemFatura[] = [];
  const vistos = new Set<string>();
  const menorOcupante = new Map<string, number>();
  for (const o of ocupantes) {
    if (o.categoriaItem === 'PAGAMENTO') continue;
    const chave = chaveDuplicado(o);
    menorOcupante.set(chave, Math.min(o.id, menorOcupante.get(chave) ?? Number.POSITIVE_INFINITY));
  }

  for (const i of ordenados) {
    if (i.categoriaItem === 'PAGAMENTO') {
      resultado.set(i.id, SEM_VINCULO('IGNORADO'));
      continue;
    }
    const chave = chaveDuplicado(i);
    if (vistos.has(chave) || (menorOcupante.get(chave) ?? Number.POSITIVE_INFINITY) < i.id) {
      resultado.set(i.id, SEM_VINCULO('DUPLICADO'));
      continue;
    }
    vistos.add(chave);
    restantes.push(i);
  }

  // Pares compatíveis avaliados uma vez só (O(N·M)); cada regra só classifica.
  const pares: Par[] = [];
  const livres = [...candidatos].sort(porId);
  for (const item of restantes) {
    for (const c of livres) {
      if (tipoCompativel(item.valor, c.tipo)) pares.push({ item, aval: avaliar(item, c) });
    }
  }

  const usados = new Set<number>();
  const regrasOrdenadas = [...regras].sort((a, b) => a.prioridade - b.prioridade);
  for (const regra of regrasOrdenadas) {
    const aceitos: { par: Par; casamento: Casamento }[] = [];
    for (const par of pares) {
      if (resultado.has(par.item.id) || usados.has(par.aval.candidato.id)) continue;
      const casamento = classificar(regra, par, ctx);
      if (casamento) aceitos.push({ par, casamento });
    }
    aceitos.sort((a, b) => compararAvaliacoes(a.par.aval, b.par.aval) || a.par.item.id - b.par.item.id);
    for (const { par, casamento } of aceitos) {
      if (resultado.has(par.item.id) || usados.has(casamento.lancamentoId)) continue;
      resultado.set(par.item.id, {
        status: casamento.status,
        lancamentoId: casamento.lancamentoId,
        pontuacao: casamento.pontuacao,
      });
      usados.add(casamento.lancamentoId);
    }
  }

  for (const i of restantes) if (!resultado.has(i.id)) resultado.set(i.id, SEM_VINCULO('SO_NA_FATURA'));

  return new Map([...resultado.entries()].sort(([a], [b]) => a - b));
}
