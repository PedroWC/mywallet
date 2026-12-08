import type { lancamentoAtualizacaoSchema } from '@extrato/shared';
import type { z } from 'zod';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { dataNoFuso, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { aplicarAlteracao } from '../domain/alteracao';
import { faturaFechada, possivelDuplicidade } from '../domain/erros';
import { type DepsLedger, detalhar, type LancamentoDetalhado } from './deps';
import { resolverReferencias } from './referencias';

export type EntradaAtualizarLancamento = {
  id: number;
  dados: z.output<typeof lancamentoAtualizacaoSchema>;
};

/** HU-11 #1/#2/#3: RN-LAN-05, RN-LAN-07, RN-LAN-08, RN-LAN-09, RN-CAD-05. */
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
    const atual = await repos.lancamentos.buscarParaAtualizar(id);
    if (!atual) return falha(naoEncontrado());

    const refs = await resolverReferencias(cadastros, dados, {
      exigirAtivos: {
        meio: dados.meioPagamentoId !== atual.meioPagamentoId,
        responsavel: dados.responsavelId !== atual.responsavelId,
        categoria: dados.categoriaId !== atual.categoriaId,
      },
    });
    if (!refs.ok) return refs;

    const hoje = dataNoFuso(this.deps.relogio.agora(), await cadastros.fuso());
    const { confirmarDuplicidade, confirmarConferido, ...entrada } = dados;
    // RN-LAN-09 antes da confirmação de conferido (RN-LAN-08): confirmar não reabre a fatura.
    const mudouValorDataOuMeio =
      entrada.valor !== atual.valor ||
      entrada.data !== atual.data ||
      entrada.meioPagamentoId !== atual.meioPagamentoId;
    if (mudouValorDataOuMeio && (await this.deps.faturaFechada(cx, usuarioId).emFaturaFechada(id))) {
      return falha(faturaFechada());
    }

    const alteracao = aplicarAlteracao(atual, entrada, { hoje, meio: refs.valor.meio, confirmarConferido });
    if (!alteracao.ok) return alteracao;
    const { dados: novos, mudouChaveDuplicidade } = alteracao.valor;

    if (mudouChaveDuplicidade && !confirmarDuplicidade) {
      const duplicados = await repos.lancamentos.buscarDuplicados({
        data: novos.data,
        valor: novos.valor,
        estabelecimentoNormalizado: novos.estabelecimentoNormalizado,
        excetoId: id,
      });
      if (duplicados.length > 0) return falha(possivelDuplicidade(duplicados));
    }

    await repos.lancamentos.atualizar(id, novos);
    const salvo = await repos.lancamentos.buscar(id);
    if (!salvo) return falha(naoEncontrado());
    return ok(await detalhar(this.deps, cx, usuarioId, salvo));
  }
}
