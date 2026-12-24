import type { Auditor, EventoAuditoria } from '../../../application/auditoria';
import { BaseUseCase, type UnidadeDeTrabalho } from '../../../application/base-use-case';
import type { CatalogoDePlanos, PlanoDoCatalogo } from '../../../application/catalogo-de-planos';
import type { ContextoExecucao } from '../../../application/contexto';
import { comPapelDoAtor } from '../../../application/permissoes';
import type { VigenciaDaAssinatura } from '../../../application/vigencia-da-assinatura';
import type { Relogio } from '../../../shared-kernel';
import { type CondicaoDeVenda, type Fornecedor, faltasParaVender } from '../domain/condicoes-de-venda';
import type { GatewayDePagamento } from '../domain/gateway';
import type { RepositoriosBilling } from '../domain/repositorios';

export interface DepsBilling<Cx> {
  repos: (cx: Cx) => RepositoriosBilling;
  vigencia: (cx: Cx) => VigenciaDaAssinatura;
  planos: (cx: Cx) => CatalogoDePlanos;
  /** RN-COB-08: falta aceitar a versão vigente dos termos ou da privacidade? */
  faltaAceite: (cx: Cx, usuarioId: number) => Promise<boolean>;
  relogio: Relogio;
  /** `null` = chaves ausentes no ambiente. */
  gateway: GatewayDePagamento | null;
  fornecedor: Fornecedor | null;
  temTermos: boolean;
  temSmtp: () => boolean;
}

export function condicoesQueFaltam<Cx>(
  d: Pick<DepsBilling<Cx>, 'gateway' | 'fornecedor' | 'temTermos' | 'temSmtp'>,
  planos: readonly PlanoDoCatalogo[],
): CondicaoDeVenda[] {
  return faltasParaVender({
    gateway: d.gateway !== null,
    smtp: d.temSmtp(),
    termos: d.temTermos,
    fornecedor: d.fornecedor !== null,
    planos,
  });
}

/**
 * Casos de uso da cobrança. Usam a unidade de trabalho sem cota: conta bloqueada também cancela e consulta
 * (decisão 18).
 */
export abstract class CasoDeUsoBilling<Entrada, Saida, Cx> extends BaseUseCase<Entrada, Saida, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly auditorDe: (cx: Cx) => Auditor,
    protected readonly deps: DepsBilling<Cx>,
  ) {
    super(uow, auditorDe);
  }

  protected async auditar(cx: Cx, ctx: ContextoExecucao, evento: EventoAuditoria): Promise<void> {
    await this.auditorDe(cx).registrar({
      ...comPapelDoAtor(ctx, evento),
      ...(ctx.ip === undefined ? {} : { ip: ctx.ip }),
    });
  }
}
