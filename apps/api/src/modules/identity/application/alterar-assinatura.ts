import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { exigirAdmin } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import {
  falha,
  type Limites,
  naoEncontrado,
  ok,
  type Result,
  type StatusAssinatura,
} from '../../../shared-kernel';
import {
  CORTESIA_MAXIMA_MS,
  cortesiaSemFim,
  motivoObrigatorio,
  motivoValido,
  planoInexistente,
  rebaixamentoProprio,
} from '../domain/plano';
import { CasoDeUsoIdentity } from './deps';
import { emailAssinaturaAlterada } from './mensagens-email';

const ROTULO_DE_SITUACAO: Record<StatusAssinatura, string> = {
  TESTE: 'em teste',
  ATIVA: 'ativa',
  SOMENTE_LEITURA: 'somente leitura',
  CANCELADA: 'cancelada',
};

export type EntradaAlterarAssinatura = {
  usuarioId: number;
  planoId: number;
  status: StatusAssinatura;
  limitesExtra: Limites;
  /** `undefined` ou `null` = sem cortesia. Com cortesia, `ate` é obrigatório e futuro (decisão 11). */
  cortesia?: { ate?: Date } | null;
  motivo: string;
};

/**
 * D2, D4, RN-PLA-05: o admin muda plano, cota extra, cortesia e status de uma conta, sempre com motivo.
 * Não lê nem devolve dado financeiro (D-11).
 */
export class AlterarAssinatura<Cx> extends CasoDeUsoIdentity<
  EntradaAlterarAssinatura,
  { usuarioId: number },
  Cx
> {
  protected override autorizar(_entrada: EntradaAlterarAssinatura, ctx: ContextoExecucao): Result<void> {
    return exigirAdmin(ctx);
  }

  protected override async executar(
    entrada: EntradaAlterarAssinatura,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<{ usuarioId: number }>> {
    const motivo = motivoValido(entrada.motivo);
    if (motivo === null) return falha(motivoObrigatorio());
    // O admin não se tranca para fora de ações de conta financeira por engano (revisão T2-O4).
    if (
      entrada.usuarioId === ctx.usuarioId &&
      (entrada.status === 'SOMENTE_LEITURA' || entrada.status === 'CANCELADA')
    ) {
      return falha(rebaixamentoProprio());
    }
    const repos = this.deps.repos(cx);
    const alvo = await repos.usuarios.buscarPorId(entrada.usuarioId);
    if (!alvo) return falha(naoEncontrado());
    const plano = await repos.planos.buscarPorId(entrada.planoId);
    if (!plano?.ativo) return falha(planoInexistente());

    const agora = this.deps.relogio.agora();
    const atual = await repos.planos.buscarAssinaturaParaAtualizar(entrada.usuarioId);
    let fimEm: Date | null = null;
    let planoAposFimId: number | null = null;
    if (entrada.cortesia) {
      const ate = entrada.cortesia.ate;
      if (!ate || ate.getTime() <= agora.getTime() || ate.getTime() > agora.getTime() + CORTESIA_MAXIMA_MS) {
        return falha(cortesiaSemFim());
      }
      fimEm = ate;
      // Volta ao plano de antes; numa cortesia já em curso, ao plano que valia antes dela.
      planoAposFimId = atual?.planoAposFimId ?? atual?.planoId ?? plano.id;
    }
    await repos.planos.atualizarAssinatura(
      entrada.usuarioId,
      {
        planoId: plano.id,
        status: entrada.status,
        limitesExtra: entrada.limitesExtra,
        fimEm,
        planoAposFimId,
        motivo,
      },
      agora,
    );
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.ASSINATURA_ALTERADA,
      atorId: ctx.usuarioId,
      alvoId: entrada.usuarioId,
      entidade: 'assinatura',
      detalhe: {
        motivo,
        planoId: plano.id,
        plano: plano.codigo,
        status: entrada.status,
        limitesExtra: entrada.limitesExtra,
        cortesiaAte: fimEm?.toISOString() ?? null,
      },
    });
    if (this.deps.mail.disponivel) {
      const mensagem = emailAssinaturaAlterada(plano.nome, ROTULO_DE_SITUACAO[entrada.status]);
      const para = alvo.email;
      this.aposCommit(() => this.deps.mail.enviar({ para, ...mensagem, tipo: 'AVISO', usuarioId: alvo.id }), {
        mensagem: 'Falha ao enviar o aviso de mudança de plano',
        extra: { usuarioId: alvo.id },
      });
    }
    return ok({ usuarioId: entrada.usuarioId });
  }
}
