import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import {
  type Centavos,
  Competencia,
  dataNoFuso,
  falha,
  naoEncontrado,
  ok,
  type Result,
} from '../../../shared-kernel';
import type { DepsBudget } from './deps';
import type { TetoDaCategoria } from './listar-tetos';

export type EntradaDefinirTeto = { categoriaId: number; valor: Centavos | null };

/**
 * RN-TET-03: grava o teto na competência de hoje (fuso do usuário); vale até a próxima definição e os meses
 * passados mantêm o da época. `valor` nulo remove dali em diante. Não liga nem exige o recurso (RN-TET-01).
 */
export class DefinirTeto<Cx> extends CasoDeUsoFinanceiro<EntradaDefinirTeto, TetoDaCategoria, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsBudget<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { categoriaId, valor }: EntradaDefinirTeto,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<TetoDaCategoria>> {
    const cadastros = this.deps.cadastros(cx, usuarioId);
    const categoria = await cadastros.categoria(categoriaId);
    if (!categoria) return falha(naoEncontrado());
    const { fuso } = await cadastros.preferencias();
    const hoje = Competencia.daData(dataNoFuso(this.deps.relogio.agora(), fuso));
    await this.deps.tetos(cx, usuarioId).definir(categoriaId, hoje, valor);
    return ok({ categoriaId, nome: categoria.nome, valor, desde: valor === null ? null : hoje });
  }
}
