import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { confirmacaoConferidoNecessaria, faturaFechada } from '../domain/erros';
import type { DepsLedger } from './deps';

export type EntradaExcluirLancamento = { id: number; confirmarConferido: boolean };

/** HU-11 #2/#3/#4: RN-LAN-08 e RN-LAN-09. Guarda uma cópia para desfazer (RN-LAN-13). */
export class ExcluirLancamento<Cx> extends CasoDeUsoFinanceiro<EntradaExcluirLancamento, void, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { id, confirmarConferido }: EntradaExcluirLancamento,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<void>> {
    const repos = this.deps.repos(cx, usuarioId);
    // Trava as faturas ligadas antes de ler o status (serializa com fechar, RN-LAN-09).
    // Fatura antes do lançamento, na mesma ordem do statement (evita deadlock); o gateway filtra
    // `usuario_id`, então o 404 de id alheio continua vindo de `buscarParaAtualizar`.
    const faturas = this.deps.faturaFechada(cx, usuarioId);
    await faturas.travarEVerificar([id]);
    const atual = await repos.lancamentos.buscarParaAtualizar(id);
    if (!atual) return falha(naoEncontrado());
    // De novo com o lançamento travado: um VINCULAR concorrente (que trava o lançamento com
    // `FOR UPDATE OF l`) já comitou ou espera por nós; vale este resultado.
    const fechada = (await faturas.travarEVerificar([id])).has(id);
    if (fechada) return falha(faturaFechada());
    if (atual.conferido && !confirmarConferido) return falha(confirmacaoConferidoNecessaria());
    // Antes de desfazer o vínculo: a cópia é do estado original. Se falhar, nada é excluído.
    await repos.lixeira.guardar(id, this.deps.relogio.agora());
    // RN-LAN-08: sem isto o FK (ON DELETE SET NULL) deixaria o item CONFERIDO sem lançamento.
    await this.deps.vinculoFatura(cx, usuarioId).desvincular([id]);
    await repos.lancamentos.excluir(id);
    return ok(undefined);
  }
}
