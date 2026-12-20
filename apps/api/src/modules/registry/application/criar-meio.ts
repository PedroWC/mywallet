import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { DadosMeio, MeioPagamento } from '../domain/meio-pagamento';
import { validarMeio } from '../domain/meio-pagamento';
import type { DepsRegistry } from './deps';

export class CriarMeio<Cx> extends CasoDeUsoFinanceiro<{ dados: DadosMeio }, MeioPagamento, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsRegistry<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    entrada: { dados: DadosMeio },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<MeioPagamento>> {
    const repos = this.deps.repos(cx, usuarioId);
    const v = validarMeio(entrada.dados);
    if (!v.ok) return v;
    const cota = await this.deps.guarda.garantir(cx, usuarioId, 'meiosPagamento', 1);
    if (!cota.ok) return cota;
    const criado = await repos.meios.criar(v.valor);
    if (!criado.ok) return criado;
    const item = await repos.meios.buscar(criado.valor);
    return item ? ok(item) : falha(naoEncontrado());
  }
}
