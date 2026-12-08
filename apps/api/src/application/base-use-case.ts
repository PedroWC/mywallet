import { type ErroDeNegocio, ok, type Result } from '../shared-kernel';
import type { Auditor, EventoAuditoria } from './auditoria';
import type { ContextoExecucao } from './contexto';

export interface UnidadeDeTrabalho<Cx> {
  executar<T, E>(fn: (cx: Cx) => Promise<Result<T, E>>): Promise<Result<T, E>>;
}

export abstract class BaseUseCase<Entrada, Saida, Cx> {
  constructor(
    private readonly uow: UnidadeDeTrabalho<Cx>,
    private readonly criarAuditor: (cx: Cx) => Auditor,
  ) {}

  protected autorizar(_entrada: Entrada, _ctx: ContextoExecucao): Result<void> {
    return ok(undefined);
  }

  protected abstract executar(entrada: Entrada, ctx: ContextoExecucao, cx: Cx): Promise<Result<Saida>>;

  protected eventoDeAuditoria(
    _entrada: Entrada,
    _saida: Saida,
    _ctx: ContextoExecucao,
  ): EventoAuditoria | null {
    return null;
  }

  async rodar(entrada: Entrada, ctx: ContextoExecucao): Promise<Result<Saida>> {
    const autorizado = this.autorizar(entrada, ctx);
    if (!autorizado.ok) return autorizado;

    return this.uow.executar<Saida, ErroDeNegocio>(async (cx) => {
      const resultado = await this.executar(entrada, ctx, cx);
      if (!resultado.ok) return resultado;
      const evento = this.eventoDeAuditoria(entrada, resultado.valor, ctx);
      if (evento) {
        const ip = evento.ip ?? ctx.ip;
        await this.criarAuditor(cx).registrar(ip === undefined ? evento : { ...evento, ip });
      }
      return resultado;
    });
  }
}
