import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { cadastroInativo } from '../../registry/application/consulta-cadastros';
import type { DepsLedger } from './deps';

export type EntradaEditarEmLote = { ids: number[]; categoriaId?: number; responsavelId?: number };

/**
 * RF-LAN-11: categoria e/ou responsável de até 100 lançamentos, tudo ou nada. Esses campos não são
 * travados por RN-LAN-08/09: vale para conferido e fatura fechada, sem desfazer a conferência.
 *
 * Exceção deliberada a RN-PAR-04: a seleção explícita do usuário pode alterar parcelas avulsas.
 * Cadastros de destino (categoria/responsável) não são travados: mesma janela de
 * `classificar-lancamento`. Cadastro de destino inativo é recusado sempre, mesmo que algum item já
 * o tenha (a edição individual só exige ativo quando o valor muda; com N itens, isso exigiria ler
 * os valores atuais de cada um, e o destino do lote é uma escolha nova do usuário).
 */
export class EditarEmLote<Cx> extends CasoDeUsoFinanceiro<EntradaEditarEmLote, { atualizados: number }, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { ids, categoriaId, responsavelId }: EntradaEditarEmLote,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<{ atualizados: number }>> {
    const unicos = [...new Set(ids)].sort((a, b) => a - b);
    const repos = this.deps.repos(cx, usuarioId);
    const cadastros = this.deps.cadastros(cx, usuarioId);
    // Mesma ordem das edições individuais: faturas, depois lançamentos (evita ORA-00060).
    await this.deps.faturaFechada(cx, usuarioId).travarEVerificar(unicos);
    const achados = await repos.lancamentos.travarVarios(unicos);
    if (achados.length !== unicos.length) return falha(naoEncontrado());
    if (categoriaId !== undefined) {
      const categoria = await cadastros.categoria(categoriaId);
      if (!categoria) return falha(naoEncontrado());
      if (!categoria.ativo) return falha(cadastroInativo());
    }
    if (responsavelId !== undefined) {
      const responsavel = await cadastros.responsavel(responsavelId);
      if (!responsavel) return falha(naoEncontrado());
      if (!responsavel.ativo) return falha(cadastroInativo());
    }
    const atualizados = await repos.lancamentos.atualizarEmLote(unicos, {
      ...(categoriaId !== undefined ? { categoriaId } : {}),
      ...(responsavelId !== undefined ? { responsavelId } : {}),
    });
    return ok({ atualizados });
  }
}
