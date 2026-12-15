import type { lancamentoAtualizacaoSchema } from '@extrato/shared';
import type { z } from 'zod';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { dataNoFuso, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { aplicarAlteracao } from '../domain/alteracao';
import { faturaFechada, possivelDuplicidade } from '../domain/erros';
import { type DepsLedger, detalhar, detalharVarios, type LancamentoDetalhado } from './deps';
import { resolverReferencias } from './referencias';

export type EntradaAtualizarLancamento = {
  id: number;
  dados: z.output<typeof lancamentoAtualizacaoSchema>;
};

/** HU-11 #1/#2/#3, HU-22 #1: RN-LAN-05, RN-LAN-07, RN-LAN-08, RN-LAN-09, RN-CAD-05. */
export class AtualizarLancamento<Cx> extends CasoDeUsoFinanceiro<
  EntradaAtualizarLancamento,
  LancamentoDetalhado,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { id, dados }: EntradaAtualizarLancamento,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<LancamentoDetalhado>> {
    const repos = this.deps.repos(cx, usuarioId);
    const cadastros = this.deps.cadastros(cx, usuarioId);
    // RN-LAN-09: trava as faturas ligadas antes de ler o status (serializa com fechar).
    // Fatura antes do lançamento, na mesma ordem do statement (evita ORA-00060); o gateway filtra
    // `usuario_id`, então o 404 de id alheio continua vindo de `buscarParaAtualizar`.
    const faturas = this.deps.faturaFechada(cx, usuarioId);
    await faturas.travarEVerificar([id]);
    const atual = await repos.lancamentos.buscarParaAtualizar(id);
    if (!atual) return falha(naoEncontrado());
    // De novo com o lançamento travado: um VINCULAR concorrente (que trava o lançamento com
    // `FOR UPDATE OF l`) já comitou ou espera por nós; vale este resultado.
    const fechada = (await faturas.travarEVerificar([id])).has(id);

    const { confirmarDuplicidade, confirmarConferido, ...entrada } = dados;
    // Antes das referências quando o que muda já se vê na entrada; a competência recalculada
    // (omitida ou null) só se conhece depois de resolver o meio.
    const informouOutraCompetencia =
      typeof entrada.competencia === 'string' && entrada.competencia !== atual.competencia.toString();
    if (
      fechada &&
      (entrada.tipo !== atual.tipo ||
        entrada.valor !== atual.valor ||
        entrada.data !== atual.data ||
        entrada.meioPagamentoId !== atual.meioPagamentoId ||
        informouOutraCompetencia)
    ) {
      return falha(faturaFechada());
    }
    const refs = await resolverReferencias(cadastros, dados, {
      exigirAtivos: {
        meio: dados.meioPagamentoId !== atual.meioPagamentoId,
        responsavel: dados.responsavelId !== atual.responsavelId,
        categoria: dados.categoriaId !== atual.categoriaId,
      },
    });
    if (!refs.ok) return refs;

    const hoje = dataNoFuso(this.deps.relogio.agora(), await cadastros.fuso());
    // RN-LAN-09 vence a confirmação de conferido (RN-LAN-08): confirmar não reabre a fatura. Com a
    // fatura fechada a confirmação é dispensada só para saber se algo travado mudou.
    const alteracao = aplicarAlteracao(atual, entrada, {
      hoje,
      meio: refs.valor.meio,
      confirmarConferido: confirmarConferido || fechada,
    });
    if (!alteracao.ok) return alteracao;
    const { dados: novos, mudouChaveDuplicidade, mudouCampoVinculado } = alteracao.valor;
    if (fechada && mudouCampoVinculado) return falha(faturaFechada());

    if (mudouChaveDuplicidade && !confirmarDuplicidade) {
      const duplicados = await repos.lancamentos.buscarDuplicados({
        data: novos.data,
        valor: novos.valor,
        estabelecimentoNormalizado: novos.estabelecimentoNormalizado,
        excetoId: id,
      });
      if (duplicados.length > 0) {
        return falha(possivelDuplicidade(await detalharVarios(this.deps, cx, usuarioId, duplicados)));
      }
    }

    const gravado = await repos.lancamentos.atualizar(id, novos);
    if (!gravado.ok) return gravado;
    // RN-LAN-08: o item da fatura em conferência volta a SO_NA_FATURA, na mesma transação.
    if (mudouCampoVinculado) await this.deps.vinculoFatura(cx, usuarioId).desvincular([id]);
    const salvo = await repos.lancamentos.buscar(id);
    if (!salvo) return falha(naoEncontrado());
    return ok(await detalhar(this.deps, cx, usuarioId, salvo));
  }
}
