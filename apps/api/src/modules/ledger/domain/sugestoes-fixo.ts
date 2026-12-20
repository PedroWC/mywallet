import { type Centavos, type Competencia, normalizarEstabelecimento } from '../../../shared-kernel';

export type LancamentoCandidato = {
  estabelecimentoNormalizado: string;
  estabelecimento: string;
  competencia: Competencia;
  valor: Centavos;
  categoriaId: number | null;
  meioPagamentoId: number;
  responsavelId: number;
  /** Dia do mês da data do lançamento. */
  dia: number;
};

export type SugestaoFixo = {
  estabelecimento: string;
  valorMediano: Centavos;
  meses: string[];
  categoriaId: number | null;
  meioPagamentoId: number;
  responsavelId: number;
  diaMes: number;
};

/** Tolerância de "valor parecido": ±10% da mediana. */
const TOLERANCIA_PERCENTUAL = 10;
/** Aumento que merece aviso: 5% ou mais sobre o lançamento anterior. */
const AUMENTO_MINIMO_PERCENTUAL = 5;

/**
 * #5: despesas avulsas que se repetem. Exige o mesmo estabelecimento em 3 competências consecutivas,
 * uma só vez em cada (compra frequente, como mercado, não é fixo), valores dentro de ±10% da mediana,
 * sequência que termina na competência atual ou na anterior e nenhum fixo ativo do mesmo estabelecimento.
 */
export function sugerirFixos(e: {
  atual: Competencia;
  candidatos: readonly LancamentoCandidato[];
  fixosAtivos: readonly { estabelecimento: string }[];
}): SugestaoFixo[] {
  const jaFixos = new Set(e.fixosAtivos.map((f) => normalizarEstabelecimento(f.estabelecimento)));
  const grupos = new Map<string, LancamentoCandidato[]>();
  for (const l of e.candidatos) {
    const g = grupos.get(l.estabelecimentoNormalizado) ?? [];
    g.push(l);
    grupos.set(l.estabelecimentoNormalizado, g);
  }
  const sugestoes: SugestaoFixo[] = [];
  for (const [chave, itens] of grupos) {
    if (jaFixos.has(chave)) continue;
    const ultimo = itens.reduce((a, b) => (b.competencia.compare(a.competencia) > 0 ? b : a));
    if (ultimo.competencia.compare(e.atual.anterior()) < 0) continue;
    const seq = [ultimo.competencia.adicionarMeses(-2), ultimo.competencia.anterior(), ultimo.competencia];
    const doMes = seq.map((c) => itens.filter((l) => l.competencia.equals(c)));
    if (doMes.some((m) => m.length !== 1)) continue;
    const tres = doMes.map((m) => m[0] as LancamentoCandidato);
    const mediana = [...tres.map((l) => l.valor)].sort((a, b) => a - b)[1] as number;
    if (mediana <= 0) continue;
    if (tres.some((l) => Math.abs(l.valor - mediana) * 100 > mediana * TOLERANCIA_PERCENTUAL)) continue;
    sugestoes.push({
      estabelecimento: ultimo.estabelecimento,
      valorMediano: mediana,
      meses: seq.map((c) => c.toString()),
      categoriaId: ultimo.categoriaId,
      meioPagamentoId: ultimo.meioPagamentoId,
      responsavelId: ultimo.responsavelId,
      diaMes: ultimo.dia,
    });
  }
  return sugestoes.sort((a, b) => a.estabelecimento.localeCompare(b.estabelecimento));
}

export type UltimoLancamentoDeFixo = { recorrenciaId: number; competencia: Competencia; valor: Centavos };

export type AumentoDeFixo = {
  recorrenciaId: number;
  descricao: string;
  valorAnterior: Centavos;
  valorAtual: Centavos;
  percentual: number;
};

/** #5: fixo cujo lançamento mais recente (do mês atual ou do anterior) subiu 5% ou mais sobre o anterior. */
export function detectarAumentos(e: {
  atual: Competencia;
  fixos: readonly { id: number; descricao: string }[];
  ultimos: readonly UltimoLancamentoDeFixo[];
}): AumentoDeFixo[] {
  const aumentos: AumentoDeFixo[] = [];
  for (const f of e.fixos) {
    const [novo, antigo] = e.ultimos
      .filter((u) => u.recorrenciaId === f.id)
      .sort((a, b) => b.competencia.compare(a.competencia));
    if (novo === undefined || antigo === undefined || antigo.valor <= 0) continue;
    if (novo.competencia.compare(e.atual.anterior()) < 0) continue;
    if ((novo.valor - antigo.valor) * 100 < antigo.valor * AUMENTO_MINIMO_PERCENTUAL) continue;
    aumentos.push({
      recorrenciaId: f.id,
      descricao: f.descricao,
      valorAnterior: antigo.valor,
      valorAtual: novo.valor,
      percentual: Math.round(((novo.valor - antigo.valor) * 100) / antigo.valor),
    });
  }
  return aumentos;
}
