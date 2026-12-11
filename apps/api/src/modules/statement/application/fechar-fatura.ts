import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, type Result } from '../../../shared-kernel';
import { faturaJaFechada, validarFechamento } from '../domain';
import type { DepsStatement } from './deps';
import { type ConferenciaVisao, montarConferencia } from './montar-conferencia';

export interface EntradaFecharFatura {
  faturaId: number;
  nota: string | null;
}

/**
 * UC-12, HU-22 #1/#2/#3 (RN-FAT-16/17): fecha a fatura sem pendências; diferença ≠ 0 exige nota.
 * Trava a fatura (`FOR UPDATE`) antes de ler a conferência: uma resolução concorrente termina antes
 * (e conta nas pendências) ou depois (e recebe FATURA_JA_FECHADA). Os lançamentos vinculados passam
 * a ser travados pelo `FaturaFechadaGateway` (RN-LAN-09).
 */
export class FecharFatura<Cx> extends CasoDeUsoFinanceiro<EntradaFecharFatura, ConferenciaVisao, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsStatement<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { faturaId, nota }: EntradaFecharFatura,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<ConferenciaVisao>> {
    const faturas = this.deps.faturas(cx, usuarioId);
    const fatura = await faturas.buscarParaAtualizar(faturaId);
    if (!fatura) return falha(naoEncontrado());
    if (fatura.status === 'FECHADA') return falha(faturaJaFechada());

    const conferencia = await montarConferencia(this.deps, cx, usuarioId, fatura.id);
    if (!conferencia.ok) return conferencia;
    const notaLimpa = nota?.trim() ? nota.trim() : null;
    const valido = validarFechamento({
      contagem: conferencia.valor.contagem,
      diferenca: conferencia.valor.diferenca,
      nota: notaLimpa,
    });
    if (!valido.ok) return valido;

    await faturas.definirStatus(fatura.id, { status: 'FECHADA', nota: notaLimpa });
    return montarConferencia(this.deps, cx, usuarioId, fatura.id);
  }
}
