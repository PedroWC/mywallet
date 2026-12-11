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

function chaveDuplicado(i: ItemFatura): string {
  return `${i.data}|${i.descricaoNormalizada}|${i.valor}`;
}

/**
 * Algoritmo de `docs/06` §7. O chamador passa só itens sem decisão do usuário e só candidatos
 * livres (RN-FAT-04). Determinístico: o resultado não depende da ordem das listas.
 *
 * Dentro de cada regra, os pares aceitos são ordenados pelo desempate de RN-FAT-09 (menor
 * diferença de dias, maior similaridade, maior pontuação, menor id do candidato, menor id do item)
 * e ligados de forma gulosa, um para um. Custo O(N·M·log(N·M)).
 */
export function conferir(
  itens: readonly ItemFatura[],
  candidatos: readonly LancamentoCandidato[],
  ctx: ContextoCasamento,
  regras: readonly RegraDeCasamento[] = REGRAS_PADRAO,
): Map<number, ResultadoCasamento> {
  const ordenados = [...itens].sort(porId);
  const resultado = new Map<number, ResultadoCasamento>();
  const restantes: ItemFatura[] = [];
  const vistos = new Set<string>();

  for (const i of ordenados) {
    if (i.categoriaItem === 'PAGAMENTO') {
      resultado.set(i.id, SEM_VINCULO('IGNORADO'));
      continue;
    }
    const chave = chaveDuplicado(i);
    if (vistos.has(chave)) {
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
      if (tipoCompativel(item.categoriaItem, c.tipo)) pares.push({ item, aval: avaliar(item, c) });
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
