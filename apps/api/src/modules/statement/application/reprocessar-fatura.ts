import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, type Result } from '../../../shared-kernel';
import { faturaJaFechada } from '../domain';
import type { DepsStatement } from './deps';
import {
  type ConferenciaVisao,
  candidatosDaFatura,
  casarItens,
  contextoCasamento,
  montarConferencia,
} from './montar-conferencia';

/**
 * RF-FAT-13: refaz o casamento dos itens sem decisão do usuário (exceto `PAGAMENTO`) com os
 * lançamentos atuais. Itens decididos ficam como estão e reservam seus lançamentos (RN-FAT-04).
 * Uma transação, começando pela trava da fatura.
 */
export class ReprocessarFatura<Cx> extends CasoDeUsoFinanceiro<{ faturaId: number }, ConferenciaVisao, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsStatement<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { faturaId }: { faturaId: number },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<ConferenciaVisao>> {
    const faturas = this.deps.faturas(cx, usuarioId);
    const fatura = await faturas.buscarParaAtualizar(faturaId);
    if (!fatura) return falha(naoEncontrado());
    if (fatura.status === 'FECHADA') return falha(faturaJaFechada());

    const itens = (await faturas.itens(fatura.id)).filter(
      (i) => i.decisaoUsuario || i.categoria !== 'PAGAMENTO',
    );
    const candidatos = await candidatosDaFatura(this.deps, cx, usuarioId, fatura, true);
    const r = casarItens(itens, candidatos, await contextoCasamento(this.deps, cx, usuarioId));
    const lancamentos = this.deps.lancamentos(cx, usuarioId);
    if (r.desmarcar.length > 0) await lancamentos.marcarConferido(r.desmarcar, false);
    if (r.marcar.length > 0) await lancamentos.marcarConferido(r.marcar, true);
    await faturas.atualizarItens(r.atualizacoes);
    return montarConferencia(this.deps, cx, usuarioId, fatura.id);
  }
}
