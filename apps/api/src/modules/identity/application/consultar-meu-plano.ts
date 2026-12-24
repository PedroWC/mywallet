import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import {
  type Centavos,
  type Funcionalidades,
  falha,
  type Limites,
  ok,
  type PrazoEfetivo,
  type Result,
  type StatusAssinatura,
} from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import type { UsoDeCota } from '../domain/plano';
import { CasoDeUsoIdentity } from './deps';

export type MeuPlano = {
  plano: { codigo: string; nome: string };
  status: StatusAssinatura;
  prazo: PrazoEfetivo;
  limites: Limites;
  funcionalidades: Funcionalidades;
  renovaSozinho: boolean;
  /** O que esta conta paga para renovar por conta própria; `null` = não há o que renovar. */
  renovacao: { planoId: number; precoMensal: Centavos } | null;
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
    const renovaSozinho = await this.deps.cobranca.renovaSozinho(cx, ctx.usuarioId);
    const bloqueada = s.status === 'SOMENTE_LEITURA' || s.status === 'CANCELADA';
    const pago =
      s.prazo.origem === 'PAGA' && !renovaSozinho && !bloqueada
        ? (await repo.listar()).find((p) => p.codigo === s.planoCodigo && p.ativo)
        : undefined;
    return ok({
      plano: { codigo: s.planoCodigo, nome: s.planoNome },
      status: s.status,
      prazo: s.prazo,
      limites: s.limites,
      funcionalidades: s.funcionalidades,
      renovaSozinho,
      renovacao:
        pago && pago.precoMensal !== null ? { planoId: pago.id, precoMensal: pago.precoMensal } : null,
      uso: await repo.usoDoUsuario(ctx.usuarioId),
    });
  }
}
