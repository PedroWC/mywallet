import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { type Centavos, Competencia, dataNoFuso, ok, type Result } from '../../../shared-kernel';
import type { DepsBudget } from './deps';

export type TetoDaCategoria = {
  categoriaId: number;
  nome: string;
  valor: Centavos | null;
  desde: Competencia | null;
};

/** RN-TET-03: todas as categorias ativas com o teto vigente hoje, no fuso do usuário. */
export class ListarTetos<Cx> extends CasoDeUsoFinanceiro<undefined, TetoDaCategoria[], Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsBudget<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    _entrada: undefined,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<TetoDaCategoria[]>> {
    const cadastros = this.deps.cadastros(cx, usuarioId);
    const { fuso } = await cadastros.preferencias();
    const hoje = Competencia.daData(dataNoFuso(this.deps.relogio.agora(), fuso));
    const categorias = await cadastros.categorias();
    const vigentes = await this.deps.tetos(cx, usuarioId).vigentesEm(hoje);
    const porCategoria = new Map(vigentes.map((t) => [t.categoriaId, t]));
    return ok(
      categorias
        .filter((c) => c.ativo)
        .map((c) => {
          const t = porCategoria.get(c.id);
          const valor = t?.valor ?? null;
          return {
            categoriaId: c.id,
            nome: c.nome,
            valor,
            desde: valor === null ? null : (t?.desde ?? null),
          };
        }),
    );
  }
}
