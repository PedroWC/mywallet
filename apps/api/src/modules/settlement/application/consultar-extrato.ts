import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { type Movimento, mesclarExtrato, saldoAReceber, situacaoDoSaldo } from '../domain';
import type { DepsSettlement } from './deps';
import type { SaldoDoResponsavel } from './saldos';

export const LIMITE_EXTRATO = 200;

export type SaidaExtrato = SaldoDoResponsavel & { movimentos: Movimento[]; truncado: boolean };

/** RF-ARE-02, HU-23 #2: saldo e os 200 movimentos mais recentes. Titular, alheio ou inexistente: 404. */
export class ConsultarExtrato<Cx> extends CasoDeUsoFinanceiro<{ responsavelId: number }, SaidaExtrato, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsSettlement<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { responsavelId }: { responsavelId: number },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<SaidaExtrato>> {
    const r = await this.deps.cadastros(cx, usuarioId).responsavel(responsavelId);
    if (!r || r.titular) return falha(naoEncontrado());
    const porResponsavel = this.deps.porResponsavel(cx, usuarioId);
    const acertos = this.deps.repos(cx, usuarioId).acertos;
    const totais = await porResponsavel.totais();
    const quitacoes = await acertos.totaisPorResponsavel();
    const lancamentos = await porResponsavel.movimentos(responsavelId, LIMITE_EXTRATO + 1);
    const doResponsavel = await acertos.doResponsavel(responsavelId, LIMITE_EXTRATO + 1);
    const c = totais.find((t) => t.responsavelId === responsavelId);
    const q = quitacoes.find((t) => t.responsavelId === responsavelId);
    const saldo = saldoAReceber({
      despesas: c?.despesas ?? 0,
      estornos: c?.estornos ?? 0,
      recebidos: q?.recebidos ?? 0,
      pagos: q?.pagos ?? 0,
    });
    const { movimentos, truncado } = mesclarExtrato(
      lancamentos.map((l) => ({
        origem: 'LANCAMENTO' as const,
        id: l.id,
        data: l.data,
        descricao: l.estabelecimento,
        tipo: l.tipo,
        valor: l.valor,
        parcela: l.parcela,
      })),
      doResponsavel.map((a) => ({
        origem: 'ACERTO' as const,
        id: a.id,
        data: a.data,
        descricao: a.observacao,
        sentido: a.sentido,
        valor: a.valor,
      })),
      LIMITE_EXTRATO,
    );
    return ok({
      responsavel: { id: r.id, nome: r.nome, ativo: r.ativo },
      saldo,
      situacao: situacaoDoSaldo(saldo),
      movimentos,
      truncado,
    });
  }
}
