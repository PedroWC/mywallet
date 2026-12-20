import type { ParcelamentoEntrada } from '@extrato/shared';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { Competencia, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { chaveIdempotenciaInvalida, idempotenciaConflito } from '../domain/erros';
import { FORMATO_CHAVE_IDEMPOTENCIA, serializarCanonico } from '../domain/idempotencia';
import { competenciaAtual, type DetalheParcelamento, detalharParcelamento } from './consultar-parcelamento';
import type { DepsLedger } from './deps';
import { planejarParcelamento } from './previa-parcelamento';

export type EntradaCriarParcelamento = { dados: ParcelamentoEntrada; chaveIdempotencia: string | null };
export type SaidaCriarParcelamento = { detalhe: DetalheParcelamento; repetido: boolean };

/** HU-15 #1 / UC-08: parcelamento e N lançamentos na mesma UoW; parcelas não passam pelo alerta de duplicidade. */
export class CriarParcelamento<Cx> extends CasoDeUsoFinanceiro<
  EntradaCriarParcelamento,
  SaidaCriarParcelamento,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  /** RNF-21: `Idempotency-Key` opcional; a repetição devolve o mesmo parcelamento (1ª parcela vinculada). */
  protected async executarPara(
    entrada: EntradaCriarParcelamento,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<SaidaCriarParcelamento>> {
    const { dados, chaveIdempotencia: chave } = entrada;
    if (chave !== null && !FORMATO_CHAVE_IDEMPOTENCIA.test(chave)) return falha(chaveIdempotenciaInvalida());
    const repos = this.deps.repos(cx, usuarioId);
    const atualDe = () => competenciaAtual(this.deps, cx, usuarioId);

    if (chave !== null) {
      const hash = this.deps.sha256(serializarCanonico(dados));
      const reserva = await repos.idempotencia.reservar(chave, hash);
      if (!reserva.reservada) {
        if (reserva.hash !== hash) return falha(idempotenciaConflito());
        if (reserva.lancamentoId === null) return falha(naoEncontrado());
        const parcela = await repos.lancamentos.buscar(reserva.lancamentoId);
        if (!parcela || parcela.parcelamentoId === null) return falha(naoEncontrado());
        const anterior = await detalharParcelamento(
          this.deps,
          cx,
          usuarioId,
          parcela.parcelamentoId,
          await atualDe(),
        );
        return anterior ? ok({ detalhe: anterior, repetido: true }) : falha(naoEncontrado());
      }
    }

    const plano = await planejarParcelamento(this.deps, cx, usuarioId, dados);
    if (!plano.ok) return plano;
    // ADR-18, CA-P15: todas as parcelas contam; estouro não grava nenhuma.
    const cota = await this.deps.guarda.garantir(
      cx,
      usuarioId,
      'lancamentosPorMes',
      plano.valor.parcelas.length,
    );
    if (!cota.ok) return cota;
    const primeiraParcela = plano.valor.parcelas[0];
    if (primeiraParcela) {
      const historico = await this.deps.guarda.garantirHistorico(
        cx,
        usuarioId,
        primeiraParcela.competencia.toString(),
      );
      if (!historico.ok) return historico;
    }
    const id = await repos.parcelamentos.criar(plano.valor.parcelamento);
    let primeira: number | null = null;
    for (const p of plano.valor.parcelas) {
      const lid = await repos.lancamentos.inserir({ ...p, parcelamentoId: id });
      primeira ??= lid;
    }
    if (chave !== null && primeira !== null) await repos.idempotencia.vincular(chave, primeira);
    const atual = Competencia.daData(plano.valor.hoje);
    const detalhe = await detalharParcelamento(this.deps, cx, usuarioId, id, atual);
    return detalhe ? ok({ detalhe, repetido: false }) : falha(naoEncontrado());
  }
}
