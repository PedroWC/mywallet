import type { lancamentoEntradaSchema } from '@extrato/shared';
import type { z } from 'zod';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { dataNoFuso, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { validarDivisao } from '../domain/divisao';
import {
  campoNaoAplicavel,
  chaveIdempotenciaInvalida,
  idempotenciaConflito,
  possivelDuplicidade,
  tipoNaoPermitidoAoAgente,
} from '../domain/erros';
import { FORMATO_CHAVE_IDEMPOTENCIA, serializarCanonico } from '../domain/idempotencia';
import type { OrigemLancamento } from '../domain/lancamento';
import { LancamentoFactory } from '../domain/lancamento-factory';
import { prepararAbastecimento } from './abastecimento';
import { type DepsLedger, detalhar, detalharVarios, type LancamentoDetalhado } from './deps';
import { conferirResponsaveisDaDivisao } from './divisao';
import { conferirEtiquetas } from './etiquetas';
import { resolverReferencias } from './referencias';

export type EntradaCriarLancamento = {
  dados: z.output<typeof lancamentoEntradaSchema>;
  chaveIdempotencia: string | null;
  /** Quem está criando; omitido = app. Só as rotas de `/agente` passam `AGENTE`. */
  origem?: OrigemLancamento;
};
export type SaidaCriarLancamento = { lancamento: LancamentoDetalhado; repetido: boolean };

/** RF-LAN-01, RN-LAN-07 (duplicidade), RNF-21 (Idempotency-Key). Só o sucesso fica gravado. */
export class CriarLancamento<Cx> extends CasoDeUsoFinanceiro<
  EntradaCriarLancamento,
  SaidaCriarLancamento,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    entrada: EntradaCriarLancamento,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<SaidaCriarLancamento>> {
    const { dados, chaveIdempotencia: chave } = entrada;
    if (chave !== null && !FORMATO_CHAVE_IDEMPOTENCIA.test(chave)) return falha(chaveIdempotenciaInvalida());
    // T2-O3 Q-4: o agente registra só despesas e estornos.
    if (entrada.origem === 'AGENTE' && dados.tipo !== 'DESPESA' && dados.tipo !== 'ESTORNO') {
      return falha(tipoNaoPermitidoAoAgente());
    }
    // #10 Q-4: o agente não divide.
    if (entrada.origem === 'AGENTE' && dados.divisao !== undefined) {
      return falha(campoNaoAplicavel('divisao', 'O agente não divide lançamentos.'));
    }

    // #8 decisão 18: o agente não etiqueta.
    if (entrada.origem === 'AGENTE' && dados.etiquetaIds !== undefined) {
      return falha(campoNaoAplicavel('etiquetaIds', 'O agente não etiqueta lançamentos.'));
    }

    const cadastros = this.deps.cadastros(cx, usuarioId);
    const repos = this.deps.repos(cx, usuarioId);
    const { confirmarDuplicidade, ...semConfirmacao } = dados;

    // RNF-21: a repetição é atendida antes de qualquer validação, mesmo que os cadastros tenham mudado.
    if (chave !== null) {
      const hash = this.deps.sha256(serializarCanonico(semConfirmacao));
      const reserva = await repos.idempotencia.reservar(chave, hash);
      if (!reserva.reservada) {
        if (reserva.hash !== hash) return falha(idempotenciaConflito());
        if (reserva.lancamentoId === null) return falha(naoEncontrado());
        const anterior = await repos.lancamentos.buscar(reserva.lancamentoId);
        if (!anterior) return falha(naoEncontrado());
        return ok({ lancamento: await detalhar(this.deps, cx, usuarioId, anterior), repetido: true });
      }
    }

    // Daqui em diante, qualquer falha faz rollback na UoW e libera a chave reservada.
    const hoje = dataNoFuso(this.deps.relogio.agora(), await cadastros.fuso());
    // RN-RES-07: o aporte não pede responsável; vale o titular.
    const titular = (await cadastros.titular())?.id;
    const responsavelId = dados.tipo === 'APORTE_RESERVA' ? titular : (dados.responsavelId ?? titular);
    if (responsavelId === undefined) return falha(naoEncontrado());
    const completos = { ...semConfirmacao, responsavelId };
    const refs = await resolverReferencias(cadastros, completos, {
      exigirAtivos: { meio: true, responsavel: true, categoria: true },
    });
    if (!refs.ok) return refs;

    const novo = LancamentoFactory.criar(
      { ...completos, estabelecimento: dados.estabelecimento, data: dados.data ?? hoje },
      { hoje, meio: refs.valor.meio },
    );
    if (!novo.ok) return novo;

    // ADR-18, RN-PLA-02: cota do mês e janela de histórico, antes de gravar.
    const cota = await this.deps.guarda.garantir(cx, usuarioId, 'lancamentosPorMes', 1);
    if (!cota.ok) return cota;
    const historico = await this.deps.guarda.garantirHistorico(
      cx,
      usuarioId,
      novo.valor.competencia.toString(),
    );
    if (!historico.ok) return historico;

    // #10: divisão entre responsáveis (RN-DIV-01); vazia ou ausente = um só responsável.
    const partes = dados.divisao ?? [];
    if (partes.length > 0) {
      const valida = validarDivisao(novo.valor, partes);
      if (!valida.ok) return valida;
      const responsaveis = await conferirResponsaveisDaDivisao(cadastros, partes);
      if (!responsaveis.ok) return responsaveis;
    }

    const etiquetaIds = dados.etiquetaIds ?? [];
    const etiquetas = await conferirEtiquetas(repos.etiquetas, etiquetaIds);
    if (!etiquetas.ok) return etiquetas;

    if (!confirmarDuplicidade) {
      const duplicados = await repos.lancamentos.buscarDuplicados({
        data: novo.valor.data,
        valor: novo.valor.valor,
        estabelecimentoNormalizado: novo.valor.estabelecimentoNormalizado,
      });
      if (duplicados.length > 0) {
        return falha(possivelDuplicidade(await detalharVarios(this.deps, cx, usuarioId, duplicados)));
      }
    }

    // RN-VEI-02..04: valida antes de gravar; qualquer falha daqui em diante desfaz a transação.
    const abastecimento =
      dados.abastecimento === undefined
        ? null
        : await prepararAbastecimento(repos.abastecimentos, novo.valor, null, dados.abastecimento, null);
    if (abastecimento && !abastecimento.ok) return abastecimento;

    const id = await repos.lancamentos.inserir(novo.valor, entrada.origem ?? 'APP');
    if (abastecimento) await repos.abastecimentos.gravar(id, abastecimento.valor);
    if (partes.length > 0) await repos.divisoes.substituir(id, partes);
    if (etiquetaIds.length > 0) await repos.etiquetas.substituir(id, etiquetaIds);
    if (chave !== null) await repos.idempotencia.vincular(chave, id);
    const criado = await repos.lancamentos.buscar(id);
    if (!criado) return falha(naoEncontrado());
    return ok({ lancamento: await detalhar(this.deps, cx, usuarioId, criado), repetido: false });
  }
}
