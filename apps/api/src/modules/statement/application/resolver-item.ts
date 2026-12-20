import type { AcaoItem } from '@extrato/shared';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import {
  type AcaoResolucao,
  type AtualizacaoItem,
  type Fatura,
  type FaturaItem,
  faturaJaFechada,
  lancamentoIncompativel,
  lancamentoJaVinculado,
  type PlanoResolucao,
  planejarResolucao,
  tipoDoItem,
} from '../domain';
import type { DepsStatement } from './deps';
import {
  type ConferenciaVisao,
  candidatosDaFatura,
  casarItens,
  contextoCasamento,
  montarConferencia,
} from './montar-conferencia';

export interface EntradaResolverItem {
  faturaId: number;
  itemId: number;
  acao: AcaoItem;
}

/**
 * UC-11, HU-20: aplica uma ação do usuário a um item da fatura. Uma transação só, que começa
 * travando a fatura (`FOR UPDATE`): ações concorrentes no mesmo item se serializam e a segunda vê o
 * resultado da primeira (CRIAR repetido devolve o estado atual, sem outro lançamento).
 * CRIAR_LANCAMENTO em item já CONFERIDO (inclusive conferido automaticamente) é `noop`: os campos
 * enviados (responsável, categoria, estabelecimento, observação) são ignorados.
 */
export class ResolverItem<Cx> extends CasoDeUsoFinanceiro<EntradaResolverItem, ConferenciaVisao, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsStatement<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    e: EntradaResolverItem,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<ConferenciaVisao>> {
    const faturas = this.deps.faturas(cx, usuarioId);
    const fatura = await faturas.buscarParaAtualizar(e.faturaId);
    if (!fatura) return falha(naoEncontrado());
    if (fatura.status === 'FECHADA') return falha(faturaJaFechada());
    const itens = await faturas.itens(fatura.id);
    const item = itens.find((i) => i.id === e.itemId);
    if (!item) return falha(naoEncontrado());

    const acao = await this.paraAcaoResolucao(cx, usuarioId, fatura, itens, item, e.acao);
    if (!acao.ok) return acao;
    const plano = planejarResolucao(item, acao.valor);
    if (!plano.ok) return plano;
    if (!plano.valor.noop) {
      const aplicado = await this.aplicar(cx, usuarioId, fatura, itens, item, e.acao, plano.valor);
      if (!aplicado.ok) return aplicado;
    }
    return montarConferencia(this.deps, cx, usuarioId, fatura.id);
  }

  /** VINCULAR: o lançamento precisa ser do usuário (senão 404), do cartão e da competência, e livre. */
  private async paraAcaoResolucao(
    cx: Cx,
    usuarioId: number,
    fatura: Fatura,
    itens: FaturaItem[],
    item: FaturaItem,
    a: AcaoItem,
  ): Promise<Result<AcaoResolucao>> {
    switch (a.acao) {
      case 'VINCULAR': {
        const l = await this.deps.lancamentos(cx, usuarioId).buscar(a.lancamentoId, { travar: true });
        if (!l) return falha(naoEncontrado());
        if (l.meioPagamentoId !== fatura.meioPagamentoId || l.competencia !== fatura.competencia.toString()) {
          return falha(lancamentoIncompativel());
        }
        const noutroItem = itens.some((i) => i.id !== item.id && i.lancamentoId === l.id);
        const noutraFatura =
          (await this.deps.faturas(cx, usuarioId).vinculadosEmOutrasFaturas(fatura.id, [l.id])).length > 0;
        if (noutroItem || noutraFatura) return falha(lancamentoJaVinculado());
        return ok({ acao: 'VINCULAR', lancamento: l });
      }
      case 'CRIAR_LANCAMENTO':
        return ok({ acao: 'CRIAR_LANCAMENTO' });
      case 'AJUSTAR':
        return ok({ acao: 'AJUSTAR', campos: a.campos });
      case 'IGNORAR':
        return ok({ acao: 'IGNORAR', nota: a.nota });
      default:
        return ok({ acao: a.acao });
    }
  }

  private async aplicar(
    cx: Cx,
    usuarioId: number,
    fatura: Fatura,
    itens: FaturaItem[],
    item: FaturaItem,
    a: AcaoItem,
    p: PlanoResolucao,
  ): Promise<Result<void>> {
    const lancamentos = this.deps.lancamentos(cx, usuarioId);
    let lancamentoId = p.item.lancamentoId;

    if (p.criarLancamento && a.acao === 'CRIAR_LANCAMENTO') {
      const cota = await this.deps.guarda.garantir(cx, usuarioId, 'lancamentosPorMes', 1);
      if (!cota.ok) return cota;
      const criado = await lancamentos.criarDoItem({
        tipo: tipoDoItem(item.valor),
        data: item.data,
        valor: Math.abs(item.valor),
        estabelecimento: a.estabelecimento ?? item.descricaoOriginal,
        observacao: a.observacao,
        meioPagamentoId: fatura.meioPagamentoId,
        competencia: fatura.competencia.toString(),
        responsavelId: a.responsavelId,
        categoriaId: a.categoriaId,
      });
      if (!criado.ok) return criado;
      lancamentoId = criado.valor;
    }

    if (p.ajustar.length > 0 && lancamentoId !== null) {
      // O gateway é silencioso para lançamento alheio: confirma a posse antes de gravar.
      if (!(await lancamentos.buscar(lancamentoId))) return falha(naoEncontrado());
      const ajustado = await lancamentos.ajustarAoItem(lancamentoId, {
        ...(p.ajustar.includes('VALOR') ? { valor: Math.abs(item.valor) } : {}),
        ...(p.ajustar.includes('DATA') ? { data: item.data } : {}),
      });
      if (!ajustado.ok) return ajustado;
    }

    if (p.desconferir.length > 0) await lancamentos.marcarConferido(p.desconferir, false);
    if (p.conferir.length > 0) await lancamentos.marcarConferido(p.conferir, true);

    let atualizacao: AtualizacaoItem = { id: item.id, ...p.item, lancamentoId };
    if (p.recasar) {
      const recasado = await this.recasar(cx, usuarioId, fatura, itens, item, p, p.recasar.semLancamentoId);
      if (recasado.marcar.length > 0) await lancamentos.marcarConferido(recasado.marcar, true);
      atualizacao = recasado.atualizacao;
    }
    await this.deps.faturas(cx, usuarioId).atualizarItens([atualizacao]);
    return ok(undefined);
  }

  /**
   * DESFAZER: casa de novo só este item, sem o lançamento solto e sem os que outros itens já
   * ocupam (o lançamento nunca é apagado, nem o ajuste desfeito).
   */
  private async recasar(
    cx: Cx,
    usuarioId: number,
    fatura: Fatura,
    itens: FaturaItem[],
    item: FaturaItem,
    p: PlanoResolucao,
    semLancamentoId: number | null,
  ): Promise<{ atualizacao: AtualizacaoItem; marcar: number[] }> {
    const ocupados = new Set(
      itens.filter((i) => i.id !== item.id && i.lancamentoId !== null).map((i) => i.lancamentoId),
    );
    const livres = (await candidatosDaFatura(this.deps, cx, usuarioId, fatura, true)).filter(
      (c) => c.id !== semLancamentoId && !ocupados.has(c.id),
    );
    const aberto: FaturaItem = { ...item, ...p.item };
    const outros = itens.filter((i) => i.id !== item.id);
    const r = casarItens([aberto], livres, await contextoCasamento(this.deps, cx, usuarioId), outros);
    const atualizacao = r.atualizacoes[0];
    if (!atualizacao) throw new Error('Item sem resultado no casamento');
    return { atualizacao, marcar: r.marcar };
  }
}
