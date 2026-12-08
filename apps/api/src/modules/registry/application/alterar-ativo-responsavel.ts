import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { type Responsavel, verificarTitularProtegido } from '../domain/responsavel';
import type { DepsRegistry } from './deps';

export class AlterarAtivoResponsavel<Cx> extends CasoDeUsoFinanceiro<
  { id: number; ativo: boolean },
  Responsavel,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsRegistry<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    entrada: { id: number; ativo: boolean },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<Responsavel>> {
    const repos = this.deps.repos(cx, usuarioId);
    const atual = await repos.responsaveis.buscar(entrada.id);
    if (!atual) return falha(naoEncontrado());
    const protegido = verificarTitularProtegido(atual);
    if (!protegido.ok) return protegido;
    await repos.responsaveis.definirAtivo(entrada.id, entrada.ativo);
    return ok({ ...atual, ativo: entrada.ativo });
  }
}
