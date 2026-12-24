import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { restauracaoExpirada } from '../domain/erros';
import { type DepsLedger, detalhar, type LancamentoDetalhado } from './deps';

/** RN-LAN-13: o aviso fica 8 s na tela; a folga cobre rede lenta e nova tentativa. */
export const JANELA_PARA_DESFAZER_MS = 600_000;

/** HU-11 #5: desfaz a exclusão de um lançamento (RN-LAN-13 a RN-LAN-17). */
export class RestaurarLancamento<Cx> extends CasoDeUsoFinanceiro<{ id: number }, LancamentoDetalhado, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { id }: { id: number },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<LancamentoDetalhado>> {
    const repos = this.deps.repos(cx, usuarioId);
    const excluidoEm = await repos.lixeira.excluidoEm(id);
    if (excluidoEm !== null) {
      if (this.deps.relogio.agora().getTime() - excluidoEm.getTime() > JANELA_PARA_DESFAZER_MS)
        return falha(restauracaoExpirada());
      const restaurado = await repos.lixeira.restaurar(id);
      if (!restaurado.ok) return restaurado;
      // RN-LAN-17: o estouro devolve falha e a unidade de trabalho desfaz a restauração.
      const cota = await this.deps.guarda.garantirDepois(cx, usuarioId, 'lancamentosPorMes', 1);
      if (!cota.ok) return cota;
    }
    // Sem cópia: o segundo toque (ou o pedido que esperou o primeiro) encontra o lançamento já de volta.
    const l = await repos.lancamentos.buscar(id);
    return l ? ok(await detalhar(this.deps, cx, usuarioId, l)) : falha(naoEncontrado());
  }
}
