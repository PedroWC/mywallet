import { ACOES_AUDITORIA } from '../../../application/auditoria';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import {
  type Centavos,
  type Funcionalidades,
  falha,
  type Limites,
  ok,
  type Result,
} from '../../../shared-kernel';
import {
  type DadosDoPlano,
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
  /** Ausentes = não mexer: a tela anterior não os conhece. */
  funcionalidades?: Funcionalidades | undefined;
  precoMensal?: Centavos | null | undefined;
  motivo: string;
};

const resumo = (d: DadosDoPlano) => ({
  ativo: d.ativo,
  padrao: d.padrao,
  limites: d.limites,
  funcionalidades: d.funcionalidades,
  precoMensalCentavos: d.precoMensal,
});

/** RN-PLA-05, CA-P08: o limite novo vale na próxima requisição (a guarda lê o plano a cada uso). */
export class AtualizarPlano<Cx> extends CasoDeUsoIdentity<EntradaAtualizarPlano, Plano, Cx> {
  protected override autorizar(_entrada: EntradaAtualizarPlano, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'SISTEMA');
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
    const depois: DadosDoPlano = {
      nome: entrada.nome,
      ativo: entrada.ativo,
      padrao: entrada.padrao,
      limites: entrada.limites,
      funcionalidades: entrada.funcionalidades ?? antes.funcionalidades,
      precoMensal: entrada.precoMensal === undefined ? antes.precoMensal : entrada.precoMensal,
    };
    await repo.atualizar(entrada.id, depois, agora);
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.PLANO_ALTERADO,
      atorId: ctx.usuarioId,
      entidade: 'plano',
      entidadeId: entrada.id,
      detalhe: {
        motivo,
        plano: antes.codigo,
        antes: resumo(antes),
        depois: resumo(depois),
      },
    });
    return ok({ ...antes, ...depois, atualizadoEm: agora });
  }
}
