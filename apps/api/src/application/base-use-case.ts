import type { ErroDeNegocio, Result } from '../shared-kernel';
import type { Auditor, EventoAuditoria } from './auditoria';
import type { ContextoExecucao } from './contexto';
import { executarComObservacao, observacaoAtual } from './contexto-observacao';

export interface UnidadeDeTrabalho<Cx> {
  executar<T, E>(fn: (cx: Cx) => Promise<Result<T, E>>): Promise<Result<T, E>>;
}

/** Evento devolvido pelo caso de uso; `atorId` omitido vem de `ctx.usuarioId`. */
export type EventoDeUseCase = Omit<EventoAuditoria, 'atorId'> & { readonly atorId?: number | null };

export abstract class BaseUseCase<Entrada, Saida, Cx> {
  constructor(
    private readonly uow: UnidadeDeTrabalho<Cx>,
    private readonly criarAuditor: (cx: Cx) => Auditor,
  ) {}

  /** Sem padrão permissivo: cada caso de uso declara a política (ver autorizacao.ts). */
  protected abstract autorizar(entrada: Entrada, ctx: ContextoExecucao): Result<void>;

  protected abstract executar(entrada: Entrada, ctx: ContextoExecucao, cx: Cx): Promise<Result<Saida>>;

  protected eventoDeAuditoria(
    _entrada: Entrada,
    _saida: Saida,
    _ctx: ContextoExecucao,
  ): EventoDeUseCase | null {
    return null;
  }

  async rodar(entrada: Entrada, ctx: ContextoExecucao): Promise<Result<Saida>> {
    const autorizado = this.autorizar(entrada, ctx);
    if (!autorizado.ok) return autorizado;

    // Dá nome ao caso de uso para o medidor de consulta lenta (O-03); sem requisição em curso, não muda nada.
    const atual = observacaoAtual();
    const executarTudo = () => this.rodarEmTransacao(entrada, ctx);
    return atual
      ? executarComObservacao({ ...atual, casoDeUso: this.constructor.name }, executarTudo)
      : executarTudo();
  }

  private rodarEmTransacao(entrada: Entrada, ctx: ContextoExecucao): Promise<Result<Saida>> {
    return this.uow.executar<Saida, ErroDeNegocio>(async (cx) => {
      const resultado = await this.executar(entrada, ctx, cx);
      if (!resultado.ok) return resultado;
      const evento = this.eventoDeAuditoria(entrada, resultado.valor, ctx);
      if (evento) {
        const ip = evento.ip ?? ctx.ip;
        const completo: EventoAuditoria = {
          ...evento,
          atorId: evento.atorId !== undefined ? evento.atorId : ctx.usuarioId,
          ...(ip === undefined ? {} : { ip }),
        };
        await this.criarAuditor(cx).registrar(completo);
      }
      return resultado;
    });
  }
}
