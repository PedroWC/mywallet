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
  podeCancelarRenovacao: boolean;
  /** O gateway parou de cobrar o cartão; a assinatura ainda existe lá. */
  renovacaoPausada: boolean;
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
    const viva = await this.deps.cobranca.assinaturaViva(cx, ctx.usuarioId);
    const renovacaoPausada = viva === 'PAUSADA';
    const podeCancelarRenovacao = viva === 'AUTORIZADA' || renovacaoPausada;
    const bloqueada = s.status === 'SOMENTE_LEITURA' || s.status === 'CANCELADA';
    const pago =
      s.prazo.origem === 'PAGA' && !podeCancelarRenovacao && !bloqueada
        ? (await repo.listar()).find((p) => p.codigo === s.planoCodigo && p.ativo)
        : undefined;
    return ok({
      plano: { codigo: s.planoCodigo, nome: s.planoNome },
      status: s.status,
      prazo: s.prazo,
      limites: s.limites,
      funcionalidades: s.funcionalidades,
      renovaSozinho: viva === 'AUTORIZADA',
      podeCancelarRenovacao,
      renovacaoPausada,
      renovacao:
        pago && pago.precoMensal !== null ? { planoId: pago.id, precoMensal: pago.precoMensal } : null,
      uso: await repo.usoDoUsuario(ctx.usuarioId),
    });
  }
}
