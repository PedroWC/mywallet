import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { Competencia, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { CompetenciaCalculator } from '../domain/competencia-calculator';
import { faturaFechada } from '../domain/erros';
import { type DepsLedger, detalhar, type LancamentoDetalhado } from './deps';

export type EntradaMoverCompetencia = { id: number; competencia: string };

/**
 * HU-21 #2 ("Mover para a próxima fatura"): grava a competência imposta, manual só se difere da
 * calculada. Fatura fechada bloqueia (RN-LAN-09). Se o lançamento estava ligado a item de fatura em
 * conferência, o item volta a SO_NA_FATURA e o lançamento deixa de ser conferido (RN-LAN-08).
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
    { id, competencia }: EntradaMoverCompetencia,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<LancamentoDetalhado>> {
    const repos = this.deps.repos(cx, usuarioId);
    const atual = await repos.lancamentos.buscarParaAtualizar(id);
    if (!atual) return falha(naoEncontrado());
    const alvo = Competencia.parse(competencia);
    if (!alvo.ok) return falha(alvo.erro);
    if (await this.deps.faturaFechada(cx, usuarioId).emFaturaFechada(id)) return falha(faturaFechada());

    const meio = await this.deps.cadastros(cx, usuarioId).meio(atual.meioPagamentoId);
    if (!meio) return falha(naoEncontrado());
    const comp = CompetenciaCalculator.forcada(
      atual.data,
      { tipo: meio.tipo, diaFechamento: meio.diaFechamento },
      alvo.valor,
    );
    if (comp.competencia.equals(atual.competencia) && comp.competenciaManual === atual.competenciaManual) {
      const igual = await repos.lancamentos.buscar(id);
      return igual ? ok(await detalhar(this.deps, cx, usuarioId, igual)) : falha(naoEncontrado());
    }

    const { id: _id, criadoEm: _criadoEm, ...dados } = atual;
    const mudou = !comp.competencia.equals(atual.competencia);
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
