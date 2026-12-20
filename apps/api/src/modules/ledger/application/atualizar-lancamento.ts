import type { lancamentoAtualizacaoSchema } from '@extrato/shared';
import type { z } from 'zod';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { dataNoFuso, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { aplicarAlteracao } from '../domain/alteracao';
import { validarDivisao } from '../domain/divisao';
import { abastecimentoNaoAplicavel, faturaFechada, possivelDuplicidade } from '../domain/erros';
import { comoEntrada, iguais, prepararAbastecimento } from './abastecimento';
import { type DepsLedger, detalhar, detalharVarios, type LancamentoDetalhado } from './deps';
import { conferirResponsaveisDaDivisao } from './divisao';
import { conferirEtiquetas } from './etiquetas';
import { resolverReferencias } from './referencias';

export type EntradaAtualizarLancamento = {
  id: number;
  dados: z.output<typeof lancamentoAtualizacaoSchema>;
};

/** HU-11 #1/#2/#3, HU-22 #1: RN-LAN-05, RN-LAN-07, RN-LAN-08, RN-LAN-09, RN-CAD-05. */
export class AtualizarLancamento<Cx> extends CasoDeUsoFinanceiro<
  EntradaAtualizarLancamento,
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
    { id, dados }: EntradaAtualizarLancamento,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<LancamentoDetalhado>> {
    const repos = this.deps.repos(cx, usuarioId);
    const cadastros = this.deps.cadastros(cx, usuarioId);
    // RN-LAN-09: trava as faturas ligadas antes de ler o status (serializa com fechar).
    // Fatura antes do lançamento, na mesma ordem do statement (evita deadlock); o gateway filtra
    // `usuario_id`, então o 404 de id alheio continua vindo de `buscarParaAtualizar`.
    const faturas = this.deps.faturaFechada(cx, usuarioId);
    await faturas.travarEVerificar([id]);
    const atual = await repos.lancamentos.buscarParaAtualizar(id);
    if (!atual) return falha(naoEncontrado());
    // De novo com o lançamento travado: um VINCULAR concorrente (que trava o lançamento com
    // `FOR UPDATE OF l`) já comitou ou espera por nós; vale este resultado.
    const fechada = (await faturas.travarEVerificar([id])).has(id);

    const { confirmarDuplicidade, confirmarConferido, abastecimento: pedido, ...restante } = dados;
    // RN-RES-07: o aporte não pede responsável; vale o titular.
    const titular = (await cadastros.titular())?.id;
    const responsavelId = restante.tipo === 'APORTE_RESERVA' ? titular : (restante.responsavelId ?? titular);
    if (responsavelId === undefined) return falha(naoEncontrado());
    const entrada = { ...restante, responsavelId };
    // Antes das referências quando o que muda já se vê na entrada; a competência recalculada
    // (omitida ou null) só se conhece depois de resolver o meio.
    const informouOutraCompetencia =
      typeof entrada.competencia === 'string' && entrada.competencia !== atual.competencia.toString();
    if (
      fechada &&
      (entrada.tipo !== atual.tipo ||
        entrada.valor !== atual.valor ||
        entrada.data !== atual.data ||
        entrada.meioPagamentoId !== atual.meioPagamentoId ||
        informouOutraCompetencia)
    ) {
      return falha(faturaFechada());
    }
    const refs = await resolverReferencias(cadastros, entrada, {
      exigirAtivos: {
        meio: entrada.meioPagamentoId !== atual.meioPagamentoId,
        responsavel: entrada.responsavelId !== atual.responsavelId,
        categoria: entrada.categoriaId !== atual.categoriaId,
      },
    });
    if (!refs.ok) return refs;

    const hoje = dataNoFuso(this.deps.relogio.agora(), await cadastros.fuso());
    // RN-LAN-09 vence a confirmação de conferido (RN-LAN-08): confirmar não reabre a fatura. Com a
    // fatura fechada a confirmação é dispensada só para saber se algo travado mudou.
    const alteracao = aplicarAlteracao(atual, entrada, {
      hoje,
      meio: refs.valor.meio,
      confirmarConferido: confirmarConferido || fechada,
    });
    if (!alteracao.ok) return alteracao;
    const { dados: novos, mudouChaveDuplicidade, mudouCampoVinculado } = alteracao.valor;
    if (fechada && mudouCampoVinculado) return falha(faturaFechada());

    // #10: `divisao` ausente mantém a gravada (e ela precisa continuar valendo para o valor, tipo e
    // responsável novos); `[]` desfaz; 2+ partes substituem (RN-DIV-01..05).
    const existentes = (await repos.divisoes.dosLancamentos([id])).get(id) ?? [];
    const efetiva = entrada.divisao ?? existentes;
    if (efetiva.length > 0) {
      const valida = validarDivisao(novos, efetiva);
      if (!valida.ok) return valida;
      const responsaveis = await conferirResponsaveisDaDivisao(
        cadastros,
        efetiva,
        new Set(existentes.map((p) => p.responsavelId)),
      );
      if (!responsaveis.ok) return responsaveis;
    }

    // #8: `etiquetaIds` ausente mantém as etiquetas; `[]` limpa. Etiquetar não mexe em nada que a fatura vincula.
    if (entrada.etiquetaIds !== undefined) {
      const etiquetas = await conferirEtiquetas(repos.etiquetas, entrada.etiquetaIds);
      if (!etiquetas.ok) return etiquetas;
    }

    if (mudouChaveDuplicidade && !confirmarDuplicidade) {
      const duplicados = await repos.lancamentos.buscarDuplicados({
        data: novos.data,
        valor: novos.valor,
        estabelecimentoNormalizado: novos.estabelecimentoNormalizado,
        excetoId: id,
      });
      if (duplicados.length > 0) {
        return falha(possivelDuplicidade(await detalharVarios(this.deps, cx, usuarioId, duplicados)));
      }
    }

    const gravado = await repos.lancamentos.atualizar(id, novos);
    if (!gravado.ok) return gravado;
    if (entrada.divisao !== undefined) await repos.divisoes.substituir(id, entrada.divisao);
    if (entrada.etiquetaIds !== undefined) await repos.etiquetas.substituir(id, entrada.etiquetaIds);
    const abastecimento = await this.atualizarAbastecimento(repos, id, novos, atual.data, pedido, fechada);
    if (!abastecimento.ok) return abastecimento;
    // RN-LAN-08: o item da fatura em conferência volta a SO_NA_FATURA, na mesma transação.
    if (mudouCampoVinculado) await this.deps.vinculoFatura(cx, usuarioId).desvincular([id]);
    const salvo = await repos.lancamentos.buscar(id);
    if (!salvo) return falha(naoEncontrado());
    return ok(await detalhar(this.deps, cx, usuarioId, salvo));
  }

  /**
   * RN-VEI-02..04. `undefined` mantém o abastecimento (e revalida o odômetro se a data mudou); `null`
   * remove (Q-2); objeto grava. Em fatura fechada ele é imutável (RN-LAN-09, CA-10): só passa o que não muda.
   */
  private async atualizarAbastecimento(
    repos: ReturnType<DepsLedger<Cx>['repos']>,
    id: number,
    novos: Parameters<typeof prepararAbastecimento>[1],
    dataAnterior: string,
    pedido: Parameters<typeof prepararAbastecimento>[3] | null | undefined,
    fechada: boolean,
  ): Promise<Result<void>> {
    const existente = (await repos.abastecimentos.dosLancamentos([id])).get(id) ?? null;
    if (pedido === undefined && existente === null) return ok(undefined);
    if (pedido === null) {
      if (existente === null) return ok(undefined);
      if (fechada) return falha(faturaFechada());
      await repos.abastecimentos.remover(id);
      return ok(undefined);
    }
    if (pedido === undefined && existente !== null && novos.tipo !== 'DESPESA') {
      return falha(abastecimentoNaoAplicavel('Remova o abastecimento antes de trocar o tipo do lançamento.'));
    }
    if (pedido === undefined && existente !== null && novos.data === dataAnterior) return ok(undefined);
    const entrada = pedido ?? (existente === null ? null : comoEntrada(existente));
    if (entrada === null) return ok(undefined);
    const preparado = await prepararAbastecimento(repos.abastecimentos, novos, id, entrada, existente);
    if (!preparado.ok) return preparado;
    if (existente !== null && iguais(existente, preparado.valor)) return ok(undefined);
    if (fechada) return falha(faturaFechada());
    await repos.abastecimentos.gravar(id, preparado.valor);
    return ok(undefined);
  }
}
