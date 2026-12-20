import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { cadastroInativo } from '../../registry/application/consulta-cadastros';
import { campoNaoAplicavel } from '../domain/erros';
import { type DepsLedger, detalhar, type LancamentoDetalhado } from './deps';

/**
 * RF-LAN-14: classifica com categoria ativa do usuário. Não exige confirmação de conferido nem
 * bloqueia fatura fechada, pois RN-LAN-08/09 não citam categoria.
 */
export class ClassificarLancamento<Cx> extends CasoDeUsoFinanceiro<
  { id: number; categoriaId: number },
  LancamentoDetalhado,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { id, categoriaId }: { id: number; categoriaId: number },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<LancamentoDetalhado>> {
    const repos = this.deps.repos(cx, usuarioId);
    const atual = await repos.lancamentos.buscar(id);
    if (!atual) return falha(naoEncontrado());
    if (atual.tipo === 'RECEITA' || atual.tipo === 'APORTE_RESERVA') {
      return falha(campoNaoAplicavel('categoriaId', 'Receita e reserva não têm categoria.'));
    }
    const categoria = await this.deps.cadastros(cx, usuarioId).categoria(categoriaId);
    if (!categoria) return falha(naoEncontrado());
    if (!categoria.ativo) return falha(cadastroInativo());
    await repos.lancamentos.atualizarCategoria(id, categoriaId);
    const salvo = await repos.lancamentos.buscar(id);
    return salvo ? ok(await detalhar(this.deps, cx, usuarioId, salvo)) : falha(naoEncontrado());
  }
}
