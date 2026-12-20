import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { validarNome } from '../domain/nome';
import type { Responsavel } from '../domain/responsavel';
import type { DepsRegistry } from './deps';

export class CriarResponsavel<Cx> extends CasoDeUsoFinanceiro<{ dados: { nome: string } }, Responsavel, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsRegistry<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    entrada: { dados: { nome: string } },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<Responsavel>> {
    const repos = this.deps.repos(cx, usuarioId);
    const nome = validarNome(entrada.dados.nome);
    if (!nome.ok) return nome;
    const cota = await this.deps.guarda.garantir(cx, usuarioId, 'responsaveis', 1);
    if (!cota.ok) return cota;
    const criado = await repos.responsaveis.criar({ nome: nome.valor, titular: false });
    if (!criado.ok) return criado;
    const item = await repos.responsaveis.buscar(criado.valor);
    return item ? ok(item) : falha(naoEncontrado());
  }
}
