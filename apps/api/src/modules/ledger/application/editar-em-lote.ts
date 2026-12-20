import { MAX_ETIQUETAS_POR_LANCAMENTO } from '@extrato/shared';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { cadastroInativo } from '../../registry/application/consulta-cadastros';
import { lancamentoDividido } from '../domain/divisao';
import { campoNaoAplicavel } from '../domain/erros';
import { etiquetaLimite } from '../domain/etiqueta';
import type { DepsLedger } from './deps';

export type EntradaEditarEmLote = {
  ids: number[];
  categoriaId?: number;
  responsavelId?: number;
  /** #8: acrescenta a etiqueta a todos os selecionados. */
  etiquetarComId?: number;
  /** #8: tira a etiqueta de todos os selecionados. */
  removerEtiquetaId?: number;
};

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
    { ids, categoriaId, responsavelId, etiquetarComId, removerEtiquetaId }: EntradaEditarEmLote,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<{ atualizados: number }>> {
    const unicos = [...new Set(ids)].sort((a, b) => a - b);
    const repos = this.deps.repos(cx, usuarioId);
    const cadastros = this.deps.cadastros(cx, usuarioId);
    // Mesma ordem das edições individuais: faturas, depois lançamentos (evita deadlock).
    await this.deps.faturaFechada(cx, usuarioId).travarEVerificar(unicos);
    const achados = await repos.lancamentos.travarVarios(unicos);
    if (achados.length !== unicos.length) return falha(naoEncontrado());
    // RN-LAN-12: receita e aporte não têm categoria; "tudo ou nada" recusa o lote que a incluiria.
    if (categoriaId !== undefined) {
      const semCategoria = await repos.lancamentos.idsSemCategoriaPorTipo(unicos);
      if (semCategoria.length > 0) {
        return falha(
          campoNaoAplicavel('categoriaId', 'Receita e reserva não têm categoria. Tire-as da seleção.'),
        );
      }
    }
    // #10: trocar o responsável de um lançamento dividido tiraria o principal da divisão.
    if (responsavelId !== undefined) {
      const divididos = await repos.divisoes.dosLancamentos(unicos);
      if (divididos.size > 0) return falha(lancamentoDividido('trocar o responsável'));
    }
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
    // #8: a etiqueta tem de ser do usuário (404 igual à inexistente) e nenhum lançamento passa de 10 (RN-ETQ-02).
    for (const etiquetaId of [etiquetarComId, removerEtiquetaId]) {
      if (etiquetaId !== undefined && !(await repos.etiquetas.buscar(etiquetaId)))
        return falha(naoEncontrado());
    }
    if (etiquetarComId !== undefined) {
      const cheios = await repos.etiquetas.lancamentosNoLimite(unicos, etiquetarComId);
      if (cheios.length > 0) {
        return falha(
          etiquetaLimite(
            `Há lançamentos com ${MAX_ETIQUETAS_POR_LANCAMENTO} etiquetas. Tire-os da seleção.`,
            'etiquetarComId',
          ),
        );
      }
    }
    // RN-ETQ-05: etiquetar não toca em valor, competência nem conferência; só categoria e responsável vão ao UPDATE.
    const atualizados =
      categoriaId !== undefined || responsavelId !== undefined
        ? await repos.lancamentos.atualizarEmLote(unicos, {
            ...(categoriaId !== undefined ? { categoriaId } : {}),
            ...(responsavelId !== undefined ? { responsavelId } : {}),
          })
        : unicos.length;
    if (etiquetarComId !== undefined) await repos.etiquetas.adicionarEmLote(unicos, etiquetarComId);
    if (removerEtiquetaId !== undefined) await repos.etiquetas.removerEmLote(unicos, removerEtiquetaId);
    return ok({ atualizados });
  }
}
