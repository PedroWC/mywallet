import type { StatusItem } from '../fatura';
import {
  avaliar,
  type Casamento,
  type ContextoCasamento,
  compararAvaliacoes,
  type ItemFatura,
  type LancamentoCandidato,
  REGRAS_PADRAO,
  type RegraDeCasamento,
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

const porId = <T extends { id: number }>(a: T, b: T) => a.id - b.id;

function chaveDuplicado(i: ItemFatura): string {
  return `${i.data}|${i.descricaoNormalizada}|${i.valor}`;
}

/**
 * Algoritmo de `docs/06` §7. O chamador passa só itens sem decisão do usuário e só candidatos
 * livres (RN-FAT-04). Determinístico: o resultado não depende da ordem das listas.
 *
 * Dentro de cada regra, o vínculo um para um é feito por rodadas: cada item livre propõe o melhor
 * candidato livre (via `tentar`) e vence a proposta com menor diferença de dias, maior similaridade,
 * maior pontuação, menor id de item e menor id de candidato (RN-FAT-09).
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

  let livres = [...candidatos].sort(porId);
  const regrasOrdenadas = [...regras].sort((a, b) => a.prioridade - b.prioridade);

  for (const regra of regrasOrdenadas) {
    for (;;) {
      let melhor: { item: ItemFatura; casamento: Casamento; aval: ReturnType<typeof avaliar> } | null = null;
      for (const item of restantes) {
        if (resultado.has(item.id)) continue;
        const casamento = regra.tentar(item, livres, ctx);
        if (!casamento) continue;
        const escolhido = livres.find((c) => c.id === casamento.lancamentoId);
        if (!escolhido) continue;
        const aval = avaliar(item, escolhido);
        if (!melhor || compararAvaliacoes(aval, melhor.aval) < 0) melhor = { item, casamento, aval };
      }
      if (!melhor) break;
      const { item, casamento } = melhor;
      resultado.set(item.id, {
        status: casamento.status,
        lancamentoId: casamento.lancamentoId,
        pontuacao: casamento.pontuacao,
      });
      livres = livres.filter((c) => c.id !== casamento.lancamentoId);
    }
  }

  for (const i of restantes) if (!resultado.has(i.id)) resultado.set(i.id, SEM_VINCULO('SO_NA_FATURA'));

  return new Map([...resultado.entries()].sort(([a], [b]) => a - b));
}
