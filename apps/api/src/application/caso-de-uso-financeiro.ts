import type { Result } from '../shared-kernel';
import type { Auditor } from './auditoria';
import { exigirAutenticado } from './autorizacao';
import { BaseUseCase, type UnidadeDeTrabalho } from './base-use-case';
import type { ContextoExecucao } from './contexto';

/** Auditor sem efeito: casos de uso financeiros não auditam (a auditoria cobre só conta/segurança, RN-USR-08). */
export const auditorNulo: Auditor = { registrar: async () => {} };

/**
 * Base dos casos de uso financeiros: exige autenticação, nunca olha `papel` (D-04) e não audita.
 * `usuarioId` vem sempre do contexto (RN-ISO-01).
 */
export abstract class CasoDeUsoFinanceiro<Entrada, Saida, Cx> extends BaseUseCase<Entrada, Saida, Cx> {
  constructor(uow: UnidadeDeTrabalho<Cx>) {
    super(uow, () => auditorNulo);
  }

  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected abstract executarPara(entrada: Entrada, usuarioId: number, cx: Cx): Promise<Result<Saida>>;

  protected override async executar(entrada: Entrada, ctx: ContextoExecucao, cx: Cx): Promise<Result<Saida>> {
    return this.executarPara(entrada, ctx.usuarioId as number, cx);
  }
}
