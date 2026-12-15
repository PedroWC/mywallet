import { type Centavos, diasEntre, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { CandidatoDaFatura } from '../../ledger/application/lancamento-gateway';
import {
  type AtualizacaoItem,
  type ContagemPorStatus,
  type ContextoCasamento,
  conferir,
  contarPorStatus,
  type Fatura,
  type FaturaItem,
  type ItemFatura,
  naoApareceram,
  pendencias,
  SIMILARIDADE_MINIMA_PADRAO,
  totalLancado,
} from '../domain';
import type { DepsStatement } from './deps';

export interface ItemConferencia extends FaturaItem {
  lancamento: CandidatoDaFatura | null;
  /** |item| − lançamento; só com lançamento. */
  diferencaValor: Centavos | null;
  /** Distância em dias entre o item e o lançamento; só com lançamento. */
  diferencaDias: number | null;
}

export interface ConferenciaVisao {
  fatura: Fatura;
  meio: { id: number; nome: string };
  totalLancado: Centavos;
  /** Total da fatura − total lançado. */
  diferenca: Centavos;
  contagem: ContagemPorStatus;
  pendencias: number;
  itens: ItemConferencia[];
  naoApareceram: CandidatoDaFatura[];
}

/**
 * RN-FAT-04: candidatos do meio na competência, sem os vinculados a itens de OUTRA fatura. `travar`
 * nos caminhos de escrita: trava os lançamentos depois da fatura (ordem fatura → lançamento).
 */
export async function candidatosDaFatura<Cx>(
  deps: DepsStatement<Cx>,
  cx: Cx,
  usuarioId: number,
  fatura: Pick<Fatura, 'id' | 'meioPagamentoId' | 'competencia'>,
  travar = false,
): Promise<CandidatoDaFatura[]> {
  const todos = await deps
    .lancamentos(cx, usuarioId)
    .candidatos(fatura.meioPagamentoId, fatura.competencia.toString(), { travar });
  if (todos.length === 0) return todos;
  const fora = new Set(
    await deps.faturas(cx, usuarioId).vinculadosEmOutrasFaturas(
      fatura.id,
      todos.map((c) => c.id),
    ),
  );
  return todos.filter((c) => !fora.has(c.id));
}

export async function contextoCasamento<Cx>(
  deps: DepsStatement<Cx>,
  cx: Cx,
  usuarioId: number,
): Promise<ContextoCasamento> {
  const p = await deps.cadastros(cx, usuarioId).preferencias();
  return { toleranciaDias: p.toleranciaDias, similaridadeMinima: SIMILARIDADE_MINIMA_PADRAO };
}

export interface CasamentoDosItens {
  atualizacoes: AtualizacaoItem[];
  /** Lançamentos a marcar como conferidos (RN-FAT-14). */
  marcar: number[];
  /** Lançamentos que estavam conferidos por um item sem decisão e deixaram de estar. */
  desmarcar: number[];
}

const paraItemFatura = (i: FaturaItem): ItemFatura => ({
  id: i.id,
  data: i.data,
  descricao: i.descricaoOriginal,
  valor: i.valor,
  parcelaNumero: i.parcelaNumero,
  parcelaTotal: i.parcelaTotal,
  categoriaItem: i.categoria,
  descricaoNormalizada: i.descricaoNormalizada,
});

/**
 * Casa os itens SEM decisão do usuário com os candidatos livres (os reservados por itens com decisão
 * ficam fora, RN-FAT-04). Usado por importar, reprocessar e desfazer. Os decididos e os `outros`
 * (itens da fatura fora da lista, no DESFAZER) ocupam a chave de duplicado (RN-FAT-10): o item
 * aberto que repete um deles de id menor continua DUPLICADO.
 */
export function casarItens(
  itens: readonly FaturaItem[],
  candidatos: readonly CandidatoDaFatura[],
  ctx: ContextoCasamento,
  outros: readonly FaturaItem[] = [],
): CasamentoDosItens {
  const decididos = itens.filter((i) => i.decisaoUsuario);
  const reservados = new Set(decididos.map((i) => i.lancamentoId).filter((id) => id !== null));
  const abertos = itens.filter((i) => !i.decisaoUsuario);
  const livres = candidatos.filter((c) => !reservados.has(c.id));
  const ocupantes = [...decididos, ...outros].map(paraItemFatura);
  const resultado = conferir(abertos.map(paraItemFatura), livres, ctx, undefined, ocupantes);

  const atualizacoes: AtualizacaoItem[] = [];
  const marcar: number[] = [];
  for (const i of abertos) {
    const r = resultado.get(i.id);
    if (!r) throw new Error('Item sem resultado no casamento');
    atualizacoes.push({
      id: i.id,
      status: r.status,
      lancamentoId: r.lancamentoId,
      pontuacao: r.pontuacao,
      decisaoUsuario: false,
      nota: i.nota,
    });
    if (r.status === 'CONFERIDO' && r.lancamentoId !== null) marcar.push(r.lancamentoId);
  }
  const mantidos = new Set([
    ...marcar,
    ...decididos.filter((i) => i.status === 'CONFERIDO').map((i) => i.lancamentoId),
  ]);
  const desmarcar = abertos
    .filter((i) => i.status === 'CONFERIDO' && i.lancamentoId !== null && !mantidos.has(i.lancamentoId))
    .map((i) => i.lancamentoId as number);
  return { atualizacoes, marcar, desmarcar };
}

/** Visão da conferência (S-14): itens com o lançamento vinculado, resumo e "não apareceu". */
export async function montarConferencia<Cx>(
  deps: DepsStatement<Cx>,
  cx: Cx,
  usuarioId: number,
  faturaId: number,
): Promise<Result<ConferenciaVisao>> {
  const faturas = deps.faturas(cx, usuarioId);
  const fatura = await faturas.buscar(faturaId);
  if (!fatura) return falha(naoEncontrado());
  const meio = await deps.cadastros(cx, usuarioId).meio(fatura.meioPagamentoId);
  if (!meio) throw new Error('Meio de pagamento da fatura não encontrado');
  const itens = await faturas.itens(faturaId);
  const candidatos = await candidatosDaFatura(deps, cx, usuarioId, fatura);
  const porId = new Map(candidatos.map((c) => [c.id, c]));
  const gateway = deps.lancamentos(cx, usuarioId);

  const visoes: ItemConferencia[] = [];
  for (const i of itens) {
    let l: CandidatoDaFatura | null = null;
    if (i.lancamentoId !== null) l = porId.get(i.lancamentoId) ?? (await gateway.buscar(i.lancamentoId));
    visoes.push({
      ...i,
      lancamento: l,
      diferencaValor: l ? Math.abs(i.valor) - l.valor : null,
      diferencaDias: l ? Math.abs(diasEntre(i.data, l.data)) : null,
    });
  }
  const contagem = contarPorStatus(itens);
  const lancado = totalLancado(candidatos);
  return ok({
    fatura,
    meio: { id: meio.id, nome: meio.nome },
    totalLancado: lancado,
    diferenca: fatura.totalFatura - lancado,
    contagem,
    pendencias: pendencias(contagem).reduce((s, p) => s + p.quantidade, 0),
    itens: visoes,
    naoApareceram: naoApareceram(candidatos, itens) as CandidatoDaFatura[],
  });
}
