import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { faturaJaFechada } from '../domain';
import type { DepsStatement } from './deps';

/**
 * Saída para a fatura importada no cartão ou mês errado: apaga a fatura EM_CONFERENCIA e seus itens,
 * numa transação que começa travando a fatura (`FOR UPDATE`). Os lançamentos que itens CONFERIDO
 * marcaram voltam a não conferidos (como no `substituir`, RN-FAT-14); os lançamentos nunca são apagados.
 * Fatura FECHADA → 409 `FATURA_JA_FECHADA` (reabra antes). Depois, o mesmo PDF pode ser importado de novo.
 */
export class ExcluirFatura<Cx> extends CasoDeUsoFinanceiro<{ faturaId: number }, void, Cx> {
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
  ): Promise<Result<void>> {
    const faturas = this.deps.faturas(cx, usuarioId);
    const fatura = await faturas.buscarParaAtualizar(faturaId);
    if (!fatura) return falha(naoEncontrado());
    if (fatura.status === 'FECHADA') return falha(faturaJaFechada());
    const conferidos = await faturas.removerItens(fatura.id);
    if (conferidos.length > 0) {
      await this.deps.lancamentos(cx, usuarioId).marcarConferido(conferidos, false);
    }
    await faturas.excluir(fatura.id);
    return ok(undefined);
  }
}
