import type { MetaReservaEntrada } from '@extrato/shared';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { Competencia, dataNoFuso, ok, type Result } from '../../../shared-kernel';
import { montarSaidaReserva, type SaidaReserva } from './consultar-reserva';
import type { DepsBudget } from './deps';

/**
 * RF-RES-02 / HU-24: grava a meta na competência de hoje (fuso do usuário); vale até a próxima linha e
 * meses passados mantêm a meta da época. Devolve a reserva atualizada na mesma transação.
 */
export class DefinirMetaReserva<Cx> extends CasoDeUsoFinanceiro<MetaReservaEntrada, SaidaReserva, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsBudget<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    meta: MetaReservaEntrada,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<SaidaReserva>> {
    const prefs = await this.deps.cadastros(cx, usuarioId).preferencias();
    const hoje = dataNoFuso(this.deps.relogio.agora(), prefs.fuso);
    const valor = meta.tipo === 'VALOR' ? meta.valor : null;
    const percentual = meta.tipo === 'PERCENTUAL' ? meta.percentual : null;
    await this.deps.metas(cx, usuarioId).definir(Competencia.daData(hoje), { valor, percentual });
    return ok(await montarSaidaReserva(this.deps, cx, usuarioId, hoje));
  }
}
