import type { Auditor, EventoAuditoria } from '../../../application/auditoria';
import { BaseUseCase, type UnidadeDeTrabalho } from '../../../application/base-use-case';
import type { ContextoExecucao } from '../../../application/contexto';
import type { Relogio } from '../../../shared-kernel';
import type { EmissorDeAccessToken, GeradorDeTokens, HasherDeSenha, MailSender } from '../domain/portas';
import type { RepositoriosIdentity } from '../domain/repositorios';

export interface DepsIdentity<Cx> {
  repos: (cx: Cx) => RepositoriosIdentity;
  relogio: Relogio;
  hasher: HasherDeSenha;
  tokens: GeradorDeTokens;
  jwt: EmissorDeAccessToken;
  mail: MailSender;
  appUrl: string;
}

/**
 * Base dos casos de uso de identity: guarda as dependências e permite auditar dentro da
 * transação quando o evento depende do caminho percorrido (vários eventos, ator ≠ contexto,
 * desfecho RECUSADO que precisa de commit).
 */
export abstract class CasoDeUsoIdentity<Entrada, Saida, Cx> extends BaseUseCase<Entrada, Saida, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly auditorDe: (cx: Cx) => Auditor,
    protected readonly deps: DepsIdentity<Cx>,
  ) {
    super(uow, auditorDe);
  }

  /** Registra o evento com o IP do contexto. `atorId` é sempre explícito. */
  protected async auditar(cx: Cx, ctx: ContextoExecucao, evento: EventoAuditoria): Promise<void> {
    const ip = evento.ip ?? ctx.ip;
    await this.auditorDe(cx).registrar({ ...evento, ...(ip === undefined ? {} : { ip }) });
  }
}
