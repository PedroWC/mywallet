import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import {
  type Centavos,
  Competencia,
  type DataCivil,
  dataNoFuso,
  ok,
  type Result,
} from '../../../shared-kernel';
import { type MesReserva, type MetaVigente, metaVigenteEm, montarEvolucao } from '../domain';
import type { DepsBudget } from './deps';

/**
 * `saldo` é POR DATA, até `hoje` (RN-RES-05: aporte de data futura ainda não conta). Já a `evolucao` é POR
 * COMPETÊNCIA: o `saldoAcumulado` de um mês inclui seus aportes/retiradas de data futura. Por isso o `saldo`
 * pode diferir do `saldoAcumulado` do mês atual.
 */
export type SaidaReserva = {
  saldo: Centavos;
  hoje: DataCivil;
  metaVigente: MetaVigente | null;
  evolucao: MesReserva[];
};

const MESES = 12;

/** Monta a saída na transação corrente; usada pela consulta e pelo `PUT` (mesma UoW). */
export async function montarSaidaReserva<Cx>(
  deps: DepsBudget<Cx>,
  cx: Cx,
  usuarioId: number,
  hoje: DataCivil,
): Promise<SaidaReserva> {
  const reserva = deps.reserva(cx, usuarioId);
  const atual = Competencia.daData(hoje);
  const inicio = atual.adicionarMeses(-(MESES - 1));
  const periodo = Array.from({ length: MESES }, (_, i) => inicio.adicionarMeses(i));
  const saldo = await reserva.saldoAte(hoje);
  const registros = await reserva.registrosDeMeta();
  const evolucao = montarEvolucao({
    periodo,
    movimentos: await reserva.movimentos(inicio, atual),
    saldoAntes: await reserva.saldoAntesDe(inicio),
    registros,
    receitas: await reserva.receitas(inicio, atual),
  });
  return { saldo, hoje, metaVigente: metaVigenteEm(registros, atual), evolucao };
}

/** UC/HU-24: saldo, evolução de 12 meses e meta vigente da reserva. */
export class ConsultarReserva<Cx> extends CasoDeUsoFinanceiro<undefined, SaidaReserva, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsBudget<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    _entrada: undefined,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<SaidaReserva>> {
    await this.deps.reserva(cx, usuarioId).iniciarRetrato();
    const prefs = await this.deps.cadastros(cx, usuarioId).preferencias();
    const hoje = dataNoFuso(this.deps.relogio.agora(), prefs.fuso);
    return ok(await montarSaidaReserva(this.deps, cx, usuarioId, hoje));
  }
}
