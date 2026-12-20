import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { DadosVeiculo, Veiculo } from '../domain/veiculo';
import { validarVeiculo } from '../domain/veiculo';
import type { DepsRegistry } from './deps';

export class CriarVeiculo<Cx> extends CasoDeUsoFinanceiro<{ dados: DadosVeiculo }, Veiculo, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsRegistry<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    entrada: { dados: DadosVeiculo },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<Veiculo>> {
    const repos = this.deps.repos(cx, usuarioId);
    const v = validarVeiculo(entrada.dados);
    if (!v.ok) return v;
    const cota = await this.deps.guarda.garantir(cx, usuarioId, 'veiculos', 1);
    if (!cota.ok) return cota;
    const criado = await repos.veiculos.criar(v.valor);
    if (!criado.ok) return criado;
    const item = await repos.veiculos.buscar(criado.valor);
    return item ? ok(item) : falha(naoEncontrado());
  }
}
