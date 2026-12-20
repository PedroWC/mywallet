import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { exigirAdmin } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, type Limites, ok, type Result } from '../../../shared-kernel';
import {
  motivoObrigatorio,
  motivoValido,
  type Plano,
  planoInexistente,
  planoPadraoInvalido,
} from '../domain/plano';
import { CasoDeUsoIdentity } from './deps';

export type EntradaAtualizarPlano = {
  id: number;
  nome: string;
  ativo: boolean;
  padrao: boolean;
  limites: Limites;
  motivo: string;
};

/** RN-PLA-05, CA-P08: o limite novo vale na próxima requisição (a guarda lê o plano a cada uso). */
export class AtualizarPlano<Cx> extends CasoDeUsoIdentity<EntradaAtualizarPlano, Plano, Cx> {
  protected override autorizar(_entrada: EntradaAtualizarPlano, ctx: ContextoExecucao): Result<void> {
    return exigirAdmin(ctx);
  }

  protected override async executar(
    entrada: EntradaAtualizarPlano,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<Plano>> {
    const motivo = motivoValido(entrada.motivo);
    if (motivo === null) return falha(motivoObrigatorio());
    if (entrada.padrao && !entrada.ativo) return falha(planoPadraoInvalido());
    const repo = this.deps.repos(cx).planos;
    const antes = await repo.buscarPorId(entrada.id);
    if (!antes) return falha(planoInexistente());
    // O plano padrão não pode ser desmarcado sem outro assumir: sempre existe um (RN-PLA-01).
    if (antes.padrao && !entrada.padrao) return falha(planoPadraoInvalido());

    const agora = this.deps.relogio.agora();
    await repo.atualizar(
      entrada.id,
      { nome: entrada.nome, ativo: entrada.ativo, padrao: entrada.padrao, limites: entrada.limites },
      agora,
    );
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.PLANO_ALTERADO,
      atorId: ctx.usuarioId,
      entidade: 'plano',
      entidadeId: entrada.id,
      detalhe: {
        motivo,
        plano: antes.codigo,
        antes: { ativo: antes.ativo, padrao: antes.padrao, limites: antes.limites },
        depois: { ativo: entrada.ativo, padrao: entrada.padrao, limites: entrada.limites },
      },
    });
    return ok({
      ...antes,
      nome: entrada.nome,
      ativo: entrada.ativo,
      padrao: entrada.padrao,
      limites: entrada.limites,
      atualizadoEm: agora,
    });
  }
}
