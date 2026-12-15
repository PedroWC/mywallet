import type { AcertoEntrada } from '@extrato/shared';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import {
  dataNoFuso,
  FORMATO_CHAVE_IDEMPOTENCIA,
  falha,
  naoEncontrado,
  ok,
  type Result,
  serializarCanonico,
} from '../../../shared-kernel';
import {
  type Acerto,
  acertoComTitular,
  chaveIdempotenciaInvalida,
  idempotenciaConflito,
  validarAcerto,
} from '../domain';
import type { DepsSettlement } from './deps';

export type EntradaRegistrarAcerto = {
  responsavelId: number;
  dados: AcertoEntrada;
  chave: string | null;
};
export type SaidaRegistrarAcerto = { acerto: Acerto; repetido: boolean };

/** RF-ARE-03, UC-13, RN-ARE-05, RNF-21: acerto idempotente; só o sucesso fica gravado. */
export class RegistrarAcerto<Cx> extends CasoDeUsoFinanceiro<
  EntradaRegistrarAcerto,
  SaidaRegistrarAcerto,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsSettlement<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { responsavelId, dados, chave }: EntradaRegistrarAcerto,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<SaidaRegistrarAcerto>> {
    if (chave !== null && !FORMATO_CHAVE_IDEMPOTENCIA.test(chave)) return falha(chaveIdempotenciaInvalida());
    const repos = this.deps.repos(cx, usuarioId);

    // RNF-21: a repetição é atendida antes de qualquer validação.
    if (chave !== null) {
      const hash = this.deps.sha256(serializarCanonico({ ...dados, responsavelId }));
      const reserva = await repos.idempotencia.reservar(chave, hash);
      if (!reserva.reservada) {
        if (reserva.hash !== hash) return falha(idempotenciaConflito());
        if (reserva.acertoId === null) return falha(naoEncontrado());
        const anterior = await repos.acertos.buscar(reserva.acertoId);
        if (!anterior) return falha(naoEncontrado());
        return ok({ acerto: anterior, repetido: true });
      }
    }

    // Daqui em diante, qualquer falha faz rollback na UoW e libera a chave reservada.
    const cadastros = this.deps.cadastros(cx, usuarioId);
    const responsavel = await cadastros.responsavel(responsavelId);
    if (!responsavel) return falha(naoEncontrado());
    if (responsavel.titular) return falha(acertoComTitular());
    const hoje = dataNoFuso(this.deps.relogio.agora(), await cadastros.fuso());
    const valido = validarAcerto(dados, hoje);
    if (!valido.ok) return valido;

    const id = await repos.acertos.inserir({ responsavelId, ...dados });
    if (chave !== null) await repos.idempotencia.vincular(chave, id);
    const criado = await repos.acertos.buscar(id);
    if (!criado) return falha(naoEncontrado());
    return ok({ acerto: criado, repetido: false });
  }
}
