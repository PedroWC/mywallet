import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, type Limites, ok, type Result, type StatusAssinatura } from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import type { UsoDeCota } from '../domain/plano';
import { CasoDeUsoIdentity } from './deps';

export type MeuPlano = {
  plano: { codigo: string; nome: string };
  status: StatusAssinatura;
  cortesiaAte: Date | null;
  limites: Limites;
  uso: UsoDeCota;
};

/** `GET /eu/plano`: só a assinatura e o uso do próprio usuário, que vêm do contexto (RN-ISO-01). */
export class ConsultarMeuPlano<Cx> extends CasoDeUsoIdentity<undefined, MeuPlano, Cx> {
  protected override autorizar(_entrada: undefined, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    _entrada: undefined,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<MeuPlano>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    const repo = this.deps.repos(cx).planos;
    const s = await repo.situacao(ctx.usuarioId, this.deps.relogio.agora());
    return ok({
      plano: { codigo: s.planoCodigo, nome: s.planoNome },
      status: s.status,
      cortesiaAte: s.cortesiaAte,
      limites: s.limites,
      uso: await repo.usoDoUsuario(ctx.usuarioId),
    });
  }
}
