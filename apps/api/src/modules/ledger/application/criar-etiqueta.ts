import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, ok, type Result } from '../../../shared-kernel';
import {
  type EtiquetaVisao,
  etiquetaNomeRepetido,
  nomeValido,
  normalizarNomeEtiqueta,
  podeCriarMais,
} from '../domain/etiqueta';
import type { DepsLedger } from './deps';

/** RN-ETQ-01: nome único por usuário, comparado normalizado (RN-LAN-11), até 200 etiquetas. */
export class CriarEtiqueta<Cx> extends CasoDeUsoFinanceiro<{ nome: string }, EtiquetaVisao, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { nome }: { nome: string },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<EtiquetaVisao>> {
    const limpo = nomeValido(nome);
    if (!limpo.ok) return limpo;
    const repo = this.deps.repos(cx, usuarioId).etiquetas;
    const normalizado = normalizarNomeEtiqueta(limpo.valor);
    if (await repo.nomeEmUso(normalizado)) return falha(etiquetaNomeRepetido());
    const cabe = podeCriarMais(await repo.contar());
    if (!cabe.ok) return cabe;
    return ok(await repo.criar(limpo.valor, normalizado));
  }
}
