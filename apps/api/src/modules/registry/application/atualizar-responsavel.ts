import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { validarNome } from '../domain/nome';
import type { Responsavel } from '../domain/responsavel';
import type { DepsRegistry } from './deps';

export class AtualizarResponsavel<Cx> extends CasoDeUsoFinanceiro<
  { id: number; dados: { nome: string } },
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
    entrada: { id: number; dados: { nome: string } },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<Responsavel>> {
    const repos = this.deps.repos(cx, usuarioId);
    const nome = validarNome(entrada.dados.nome);
    if (!nome.ok) return nome;
    const atual = await repos.responsaveis.buscar(entrada.id);
    if (!atual) return falha(naoEncontrado());
    // Só o nome muda: `titular` fica como está.
    const r = await repos.responsaveis.atualizar(entrada.id, { nome: nome.valor, titular: atual.titular });
    if (!r.ok) return r;
    const item = await repos.responsaveis.buscar(entrada.id);
    return item ? ok(item) : falha(naoEncontrado());
  }
}
