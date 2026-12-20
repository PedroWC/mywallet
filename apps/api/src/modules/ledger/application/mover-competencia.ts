import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { Competencia, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { CompetenciaCalculator } from '../domain/competencia-calculator';
import { confirmacaoConferidoNecessaria, faturaFechada } from '../domain/erros';
import { MEIO_SEM_FECHAMENTO } from '../domain/lancamento-factory';
import { type DepsLedger, detalhar, type LancamentoDetalhado } from './deps';

export type EntradaMoverCompetencia = { id: number; competencia: string; confirmarConferido: boolean };

/**
 * HU-21 #2 ("Mover para a próxima fatura"): grava a competência imposta, manual só se difere da
 * calculada. Fatura fechada bloqueia (RN-LAN-09). Lançamento conferido exige confirmação; o item
 * de fatura em conferência volta a SO_NA_FATURA e o lançamento deixa de ser conferido (RN-LAN-08).
 */
export class MoverCompetencia<Cx> extends CasoDeUsoFinanceiro<
  EntradaMoverCompetencia,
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
    { id, competencia, confirmarConferido }: EntradaMoverCompetencia,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<LancamentoDetalhado>> {
    const repos = this.deps.repos(cx, usuarioId);
    // Trava as faturas ligadas antes de ler o status (serializa com fechar, RN-LAN-09).
    // Fatura antes do lançamento, na mesma ordem do statement (evita deadlock); o gateway filtra
    // `usuario_id`, então o 404 de id alheio continua vindo de `buscarParaAtualizar`.
    const faturas = this.deps.faturaFechada(cx, usuarioId);
    await faturas.travarEVerificar([id]);
    const atual = await repos.lancamentos.buscarParaAtualizar(id);
    if (!atual) return falha(naoEncontrado());
    // De novo com o lançamento travado: um VINCULAR concorrente (que trava o lançamento com
    // `FOR UPDATE OF l`) já comitou ou espera por nós; vale este resultado.
    const fechada = (await faturas.travarEVerificar([id])).has(id);
    const alvo = Competencia.parse(competencia);
    if (!alvo.ok) return falha(alvo.erro);
    if (fechada) return falha(faturaFechada());

    const meio =
      atual.meioPagamentoId === null
        ? MEIO_SEM_FECHAMENTO
        : await this.deps.cadastros(cx, usuarioId).meioParaCompetencia(atual.meioPagamentoId);
    if (!meio) return falha(naoEncontrado());
    const comp = CompetenciaCalculator.forcada(atual.data, meio, alvo.valor);
    // ADR-18: mover para antes da janela de histórico do plano é como criar nela.
    const historico = await this.deps.guarda.garantirHistorico(cx, usuarioId, comp.competencia.toString());
    if (!historico.ok) return historico;
    if (comp.competencia.equals(atual.competencia) && comp.competenciaManual === atual.competenciaManual) {
      const igual = await repos.lancamentos.buscar(id);
      return igual ? ok(await detalhar(this.deps, cx, usuarioId, igual)) : falha(naoEncontrado());
    }

    const mudou = !comp.competencia.equals(atual.competencia);
    if (mudou && atual.conferido && !confirmarConferido) return falha(confirmacaoConferidoNecessaria());
    const { id: _id, criadoEm: _criadoEm, ...dados } = atual;
    const gravado = await repos.lancamentos.atualizar(id, {
      ...dados,
      ...comp,
      conferido: mudou ? false : atual.conferido,
      conferidoEm: mudou ? null : atual.conferidoEm,
    });
    if (!gravado.ok) return gravado;
    if (mudou) await this.deps.vinculoFatura(cx, usuarioId).desvincular([id]);
    const salvo = await repos.lancamentos.buscar(id);
    return salvo ? ok(await detalhar(this.deps, cx, usuarioId, salvo)) : falha(naoEncontrado());
  }
}
