import type { MapeamentoPlanilha } from '@extrato/shared';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, normalizarEstabelecimento, ok, type Result } from '../../../shared-kernel';
import {
  cortarPorPontoDeCodigo,
  type LancamentoImportado,
  MAX_ESTABELECIMENTO_IMPORTADO,
} from '../../ledger/application/importacao-lancamentos';
import {
  interpretarPlanilha,
  type LinhaInterpretada,
  type PlanilhaInterpretada,
  type PlanilhaLida,
  type ProblemaPlanilha,
  planilhaInvalida,
} from '../domain';
import type { DepsImporting } from './deps';
import { aplicarMapeamento, validarMapeamento } from './mapeamento';

/** Todo `.xlsx` é um ZIP: começa por `PK\x03\x04`. Recusa cedo o que não é (Review Focus 4). */
const ASSINATURA_ZIP = [0x50, 0x4b, 0x03, 0x04];
export const temAssinaturaZip = (b: Uint8Array) => ASSINATURA_ZIP.every((x, i) => b[i] === x);

export interface ContagemImportacao {
  /** Linhas de dados vistas: aImportar + jaImportadas + ignoradas + pendencias. */
  lidas: number;
  aImportar: number;
  jaImportadas: number;
  ignoradas: number;
  /** Sem mapeamento ou com dado inválido (data, valor, estabelecimento ou proprietário vazio). */
  pendencias: number;
  ambiguas: number;
}

export interface ImportacaoPreparada {
  abas: PlanilhaInterpretada['abas'];
  proprietarios: PlanilhaInterpretada['proprietarios'];
  /** Linhas a gravar (inclui as que já existem; a gravação as conta como já importadas). */
  linhas: LancamentoImportado[];
  contagemBase: Omit<ContagemImportacao, 'aImportar' | 'jaImportadas'>;
  problemas: ProblemaPlanilha[];
}

const INVALIDAS = new Set(['DATA_INVALIDA', 'VALOR_INVALIDO']);

/** O mapa aceita `valor` de até 80 caracteres: o proprietário volta cortado para o mapa poder voltar. */
const MAX_PROPRIETARIO = 80;
const cortarProprietario = (s: string) => cortarPorPontoDeCodigo(s, MAX_PROPRIETARIO).trimEnd();

/**
 * Revisão final #9: o `.xlsx` é lido ANTES de abrir a UoW (o parse não segura conexão do pool).
 * Só em memória; nada é gravado nem logado.
 */
export async function lerPlanilha(
  leitor: DepsImporting<unknown>['leitor'],
  bytes: Uint8Array,
): Promise<Result<PlanilhaLida>> {
  if (!temAssinaturaZip(bytes)) return falha(planilhaInvalida());
  return leitor.ler(bytes);
}

/** Interpreta a planilha já lida e aplica o mapa (UC-14 passos 2–4); nada é gravado nem logado. */
export async function prepararImportacao<Cx>(
  deps: DepsImporting<Cx>,
  cx: Cx,
  usuarioId: number,
  planilha: PlanilhaLida,
  m: MapeamentoPlanilha,
): Promise<Result<ImportacaoPreparada>> {
  const cadastros = deps.cadastros(cx, usuarioId);
  const mapaValido = await validarMapeamento(cadastros, m);
  if (!mapaValido.ok) return mapaValido;

  // Categoria inativa ou inexistente: linha fica sem categoria (pendente de classificação).
  const categorias = (await cadastros.categorias()).filter((c) => c.ativo);
  const interp = interpretarPlanilha(planilha, {
    categorias,
    palavras: { receita: m.palavrasReceita, estorno: m.palavrasEstorno },
  });
  if (!interp.ok) return interp;
  const p = {
    ...interp.valor,
    linhas: interp.valor.linhas.map((l) => ({ ...l, proprietario: cortarProprietario(l.proprietario) })),
  };
  const porProprietario = new Map<string, number>();
  for (const x of interp.valor.proprietarios) {
    const valor = cortarProprietario(x.valor);
    porProprietario.set(valor, (porProprietario.get(valor) ?? 0) + x.linhas);
  }

  const problemas = [...p.problemas];
  const completas: LinhaInterpretada[] = [];
  for (const l of p.linhas) {
    // "-", "?", "***" normalizam para vazio: não identificam o estabelecimento (coluna normalizada NOT NULL).
    // Normaliza o texto já cortado como será gravado (evita coluna normalizada vazia no banco).
    if (
      normalizarEstabelecimento(cortarPorPontoDeCodigo(l.estabelecimento, MAX_ESTABELECIMENTO_IMPORTADO)) ===
      ''
    )
      problemas.push({ aba: l.aba, linha: l.linha, motivo: 'ESTABELECIMENTO_VAZIO' });
    else if (l.proprietario === '')
      problemas.push({ aba: l.aba, linha: l.linha, motivo: 'PROPRIETARIO_VAZIO' });
    else completas.push(l);
  }
  const incompletas = p.linhas.length - completas.length;
  const invalidas = p.problemas.filter((x) => INVALIDAS.has(x.motivo)).length;

  const { aImportar, ignoradasPorMapa, pendencias } = aplicarMapeamento(completas, m);
  const importaveis = new Set(aImportar.map((l) => `${l.aba}|${l.linha}`));
  for (const l of pendencias) problemas.push({ aba: l.aba, linha: l.linha, motivo: 'SEM_MAPEAMENTO' });

  const ordemAba = new Map(p.abas.map((a, i) => [a.nome, i]));
  problemas.sort((a, b) => (ordemAba.get(a.aba) ?? 0) - (ordemAba.get(b.aba) ?? 0) || a.linha - b.linha);

  return ok({
    abas: p.abas,
    proprietarios: [...porProprietario]
      .map(([valor, linhas]) => ({ valor, linhas }))
      .filter((x) => x.valor !== ''),
    linhas: aImportar.map((l) => ({
      tipo: l.tipo,
      data: l.data,
      competencia: l.competencia.toString(),
      estabelecimento: l.estabelecimento,
      observacao: l.observacao,
      valor: l.valor,
      meioPagamentoId: l.meioPagamentoId,
      responsavelId: l.responsavelId,
      categoriaId: l.categoriaId,
      pagoComReserva: l.pagoComReserva,
      conferido: l.conferido,
      chaveImportacao: deps.sha256(l.textoChave),
    })),
    contagemBase: {
      lidas: p.linhas.length + p.ignoradas + invalidas,
      ignoradas: p.ignoradas + ignoradasPorMapa,
      pendencias: pendencias.length + incompletas + invalidas,
      // Só as linhas que seriam importadas (as ignoradas e pendentes não pedem revisão do tipo).
      ambiguas: p.problemas.filter(
        (x) => x.motivo === 'NEGATIVO_AMBIGUO' && importaveis.has(`${x.aba}|${x.linha}`),
      ).length,
    },
    problemas,
  });
}

export interface PreviaPlanilhaResultado {
  abas: { nome: string; competencia: string; linhas: number }[];
  proprietarios: { valor: string; linhas: number }[];
  contagem: ContagemImportacao;
  problemas: ProblemaPlanilha[];
}

/** HU-25 #1/#2, UC-14 passo 4: prévia sem gravar nada; `jaImportadas` = chaves já gravadas (RN-IMP-06). */
type EntradaPrevia = { bytes: Uint8Array; mapeamento: MapeamentoPlanilha };

export class PreviaPlanilha<Cx> extends CasoDeUsoFinanceiro<
  EntradaPrevia & { planilha: PlanilhaLida },
  PreviaPlanilhaResultado,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsImporting<Cx>,
  ) {
    super(uow);
  }

  /** Autoriza, lê o arquivo fora da transação e só então abre a UoW. */
  override async rodar(e: EntradaPrevia, ctx: ContextoExecucao): Promise<Result<PreviaPlanilhaResultado>> {
    const autorizado = this.autorizar({ ...e, planilha: { abas: [] } }, ctx);
    if (!autorizado.ok) return autorizado;
    const lida = await lerPlanilha(this.deps.leitor, e.bytes);
    if (!lida.ok) return lida;
    return super.rodar({ ...e, planilha: lida.valor }, ctx);
  }

  protected async executarPara(
    e: EntradaPrevia & { planilha: PlanilhaLida },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<PreviaPlanilhaResultado>> {
    const prep = await prepararImportacao(this.deps, cx, usuarioId, e.planilha, e.mapeamento);
    if (!prep.ok) return prep;
    const { abas, proprietarios, linhas, contagemBase, problemas } = prep.valor;
    const existentes = await this.deps
      .gravador(cx, usuarioId)
      .existentes(linhas.map((l) => l.chaveImportacao));
    const jaImportadas = linhas.filter((l) => existentes.has(l.chaveImportacao)).length;
    return ok({
      abas: abas.map((a) => ({ nome: a.nome, competencia: a.competencia.toString(), linhas: a.linhas })),
      proprietarios,
      contagem: {
        lidas: contagemBase.lidas,
        aImportar: linhas.length - jaImportadas,
        jaImportadas,
        ignoradas: contagemBase.ignoradas,
        pendencias: contagemBase.pendencias,
        ambiguas: contagemBase.ambiguas,
      },
      problemas,
    });
  }
}
