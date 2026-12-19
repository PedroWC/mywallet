import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { DadosVeiculo, Veiculo } from '../domain/veiculo';
import { validarVeiculo } from '../domain/veiculo';
import type { DepsRegistry } from './deps';

export class AtualizarVeiculo<Cx> extends CasoDeUsoFinanceiro<
  { id: number; dados: DadosVeiculo },
  Veiculo,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsRegistry<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    entrada: { id: number; dados: DadosVeiculo },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<Veiculo>> {
    const repos = this.deps.repos(cx, usuarioId);
    const v = validarVeiculo(entrada.dados);
    if (!v.ok) return v;
    if (!(await repos.veiculos.buscar(entrada.id))) return falha(naoEncontrado());
    const r = await repos.veiculos.atualizar(entrada.id, v.valor);
    if (!r.ok) return r;
    const item = await repos.veiculos.buscar(entrada.id);
    return item ? ok(item) : falha(naoEncontrado());
  }
}
