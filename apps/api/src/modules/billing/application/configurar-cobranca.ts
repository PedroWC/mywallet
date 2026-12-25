import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { permitirAnonimo } from '../../../application/autorizacao';
import type { PlanoDoCatalogo } from '../../../application/catalogo-de-planos';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import { falha, ok, type Result } from '../../../shared-kernel';
import type { ConfiguracaoDeCobranca } from '../domain/cobranca';
import {
  type CondicaoDeVenda,
  type Fornecedor,
  padraoTemLimites,
  planosAVenda,
} from '../domain/condicoes-de-venda';
import { planoDeTesteInvalido, vendaIndisponivel } from '../domain/erros';
import { CasoDeUsoBilling, condicoesQueFaltam } from './deps';

export type SituacaoDaCobranca = ConfiguracaoDeCobranca & {
  vendaEfetiva: boolean;
  faltas: CondicaoDeVenda[];
};

abstract class CasoDeConfiguracao<E, Cx> extends CasoDeUsoBilling<E, SituacaoDaCobranca, Cx> {
  protected override autorizar(_entrada: E, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'SISTEMA');
  }

  protected situacao(config: ConfiguracaoDeCobranca, planos: readonly PlanoDoCatalogo[]): SituacaoDaCobranca {
    const faltas = condicoesQueFaltam(this.deps, planos);
    return { ...config, vendaEfetiva: config.vendaAtiva && faltas.length === 0, faltas };
  }
}

export class ConsultarConfiguracaoDeCobranca<Cx> extends CasoDeConfiguracao<undefined, Cx> {
  protected override async executar(_entrada: undefined, _ctx: ContextoExecucao, cx: Cx) {
    const config = await this.deps.repos(cx).configuracao.ler();
    return ok(this.situacao(config, await this.deps.planos(cx).listar()));
  }
}

type Entrada = Pick<ConfiguracaoDeCobranca, 'vendaAtiva' | 'diasTeste' | 'planoTesteId' | 'diasCarencia'>;

/** D-13, RN-COB-01: ligar a venda exige todas as condições; desligar não afeta quem já paga. */
export class ConfigurarCobranca<Cx> extends CasoDeConfiguracao<Entrada, Cx> {
  protected override async executar(
    entrada: Entrada,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<SituacaoDaCobranca>> {
    const repo = this.deps.repos(cx).configuracao;
    const antes = await repo.travar();
    const planos = await this.deps.planos(cx).listar();
    const faltas = condicoesQueFaltam(this.deps, planos);
    if (entrada.vendaAtiva && faltas.length > 0) return falha(vendaIndisponivel(faltas));
    if (
      entrada.planoTesteId !== null &&
      !planos.some((p) => p.id === entrada.planoTesteId && p.ativo && !p.padrao)
    ) {
      return falha(planoDeTesteInvalido());
    }
    const agora = this.deps.relogio.agora();
    await repo.gravar({ ...entrada, atualizadoPor: ctx.usuarioId }, agora);
    const { atualizadoEm: _, ...anterior } = antes;
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.COBRANCA_CONFIGURADA,
      atorId: ctx.usuarioId,
      entidade: 'configuracao_cobranca',
      detalhe: { antes: anterior, depois: entrada },
    });
    return ok(this.situacao({ ...entrada, atualizadoEm: agora }, planos));
  }
}

export type PlanosPublicos = {
  vendaAtiva: boolean;
  diasTeste: number | null;
  planos: PlanoDoCatalogo[];
  fornecedor: Fornecedor | null;
};

/** `GET /planos`: com a venda desligada, nenhum preço nem dado de quem vende sai daqui (CA-X03). */
export class ConsultarPlanosPublicos<Cx> extends CasoDeUsoBilling<undefined, PlanosPublicos, Cx> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  protected override async executar(
    _entrada: undefined,
    _ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<PlanosPublicos>> {
    const config = await this.deps.repos(cx).configuracao.ler();
    const planos = await this.deps.planos(cx).listar();
    if (!config.vendaAtiva || condicoesQueFaltam(this.deps, planos).length > 0) {
      return ok({ vendaAtiva: false, diasTeste: null, planos: [], fornecedor: null });
    }
    const temTeste = config.planoTesteId !== null && padraoTemLimites(planos);
    return ok({
      vendaAtiva: true,
      diasTeste: temTeste ? config.diasTeste : null,
      planos: [...planos.filter((p) => p.padrao), ...planosAVenda(planos)],
      fornecedor: this.deps.fornecedor,
    });
  }
}
