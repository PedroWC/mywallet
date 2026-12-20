import type { ErroDeNegocio, Result } from '../shared-kernel';
import type { Auditor, EventoAuditoria } from './auditoria';
import type { ContextoExecucao } from './contexto';
import { executarComObservacao, observacaoAtual } from './contexto-observacao';

/** Quem está executando: a unidade de trabalho pode decidir antes de abrir o caso de uso (RN-PLA-04). */
export type MetaDeExecucao = { casoDeUso: string; usuarioId: number | null };

export interface UnidadeDeTrabalho<Cx> {
  executar<T, E>(fn: (cx: Cx) => Promise<Result<T, E>>, meta?: MetaDeExecucao): Promise<Result<T, E>>;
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
    const inicio = performance.now();
    const atual = observacaoAtual();
    const nome = this.constructor.name;
    const registrar = (resultado: string): void => {
      // Só nome, usuário, resultado e duração: nunca a entrada nem a saída (RNF-09, RNF-11, D-27).
      try {
        atual?.logger()?.info(
          {
            caso_de_uso: nome,
            usuario_id: ctx.usuarioId,
            resultado,
            duracao_ms: Math.round(performance.now() - inicio),
          },
          'caso_de_uso',
        );
      } catch {
        // registrar nunca muda o resultado do caso de uso
      }
    };

    const autorizado = this.autorizar(entrada, ctx);
    if (!autorizado.ok) {
      registrar(autorizado.erro.code);
      return autorizado;
    }

    // Dá nome ao caso de uso para o medidor de consulta lenta (O-03); sem requisição em curso, não muda nada.
    const executarTudo = () => this.rodarEmTransacao(entrada, ctx);
    try {
      const resultado = await (atual
        ? executarComObservacao({ ...atual, casoDeUso: nome }, executarTudo)
        : executarTudo());
      registrar(resultado.ok ? 'ok' : resultado.erro.code);
      return resultado;
    } catch (erro) {
      registrar('excecao');
      throw erro;
    }
  }

  private rodarEmTransacao(entrada: Entrada, ctx: ContextoExecucao): Promise<Result<Saida>> {
    const meta: MetaDeExecucao = { casoDeUso: this.constructor.name, usuarioId: ctx.usuarioId };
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
    }, meta);
  }
}
