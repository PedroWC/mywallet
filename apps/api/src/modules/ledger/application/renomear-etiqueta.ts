import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import {
  type EtiquetaVisao,
  etiquetaNomeRepetido,
  nomeValido,
  normalizarNomeEtiqueta,
} from '../domain/etiqueta';
import type { DepsLedger } from './deps';

export class RenomearEtiqueta<Cx> extends CasoDeUsoFinanceiro<
  { id: number; nome: string },
  EtiquetaVisao,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { id, nome }: { id: number; nome: string },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<EtiquetaVisao>> {
    const repo = this.deps.repos(cx, usuarioId).etiquetas;
    // 404 antes de qualquer outra coisa: etiqueta alheia é igual à inexistente (RN-ISO-03).
    if (!(await repo.buscar(id))) return falha(naoEncontrado());
    const limpo = nomeValido(nome);
    if (!limpo.ok) return limpo;
    const normalizado = normalizarNomeEtiqueta(limpo.valor);
    if (await repo.nomeEmUso(normalizado, id)) return falha(etiquetaNomeRepetido());
    const atualizada = await repo.renomear(id, limpo.valor, normalizado);
    return atualizada ? ok(atualizada) : falha(naoEncontrado());
  }
}
