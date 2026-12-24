import { AsyncLocalStorage } from 'node:async_hooks';
import type { Auditor, EventoAuditoria } from '../../../application/auditoria';
import { BaseUseCase, type UnidadeDeTrabalho } from '../../../application/base-use-case';
import type { CobrancaDaConta } from '../../../application/cobranca-da-conta';
import type { ContadorDeTaxa } from '../../../application/contador-de-taxa';
import type { ContextoExecucao } from '../../../application/contexto';
import type { GuardaDeCota } from '../../../application/cota';
import type { DadosDoUsuarioDoModulo } from '../../../application/dados-do-usuario';
import type { MailSender } from '../../../application/mail';
import type { OnboardingFinanceiro } from '../../../application/onboarding';
import { comPapelDoAtor } from '../../../application/permissoes';
import type { Relogio, Result } from '../../../shared-kernel';
import type { TextosLegais } from '../domain/cadastro';
import type {
  EmissorDeAccessToken,
  FalhasDeLogin,
  GeradorDeTokens,
  HasherDeSenha,
  VerificadorDeCaptcha,
} from '../domain/portas';
import type { RepositoriosIdentity } from '../domain/repositorios';

/** T2-O6: o que o cadastro público precisa do ambiente. Nulo = não configurado, e o cadastro não abre (D-12). */
export interface DepsCadastro {
  captcha: VerificadorDeCaptcha | null;
  textosLegais: TextosLegais;
  contador: ContadorDeTaxa;
  /** `porProvedorHora`: teto dos provedores públicos (gmail.com…), no lugar de `porDominioHora`. */
  limites: { porEmailDia: number; porDominioHora: number; porProvedorHora: number };
}

export interface DepsIdentity<Cx> {
  repos: (cx: Cx) => RepositoriosIdentity;
  relogio: Relogio;
  hasher: HasherDeSenha;
  tokens: GeradorDeTokens;
  jwt: EmissorDeAccessToken;
  /** Na conexão da transação do login (E2). */
  falhasDeLogin: (cx: Cx) => FalhasDeLogin;
  /** E4: instante da última cópia do backup fora do servidor; `null` se nunca houve ou não dá para saber. */
  ultimaCopiaExterna: () => Promise<Date | null>;
  mail: MailSender;
  /** ADR-18: cota de tokens de API. */
  guarda: GuardaDeCota<Cx>;
  onboarding: OnboardingFinanceiro<Cx>;
  /** T2-O7: teste da conta nova e situação da renovação, do módulo `billing`. */
  cobranca: CobrancaDaConta<Cx>;
  /** Portas dos módulos financeiros, na ordem de remoção (filhos antes dos pais). */
  dadosDoUsuario: readonly DadosDoUsuarioDoModulo<Cx>[];
  cadastro: DepsCadastro;
  appUrl: string;
  /** Avisos operacionais (a composição passa o pino). Nunca recebe link, token ou e-mail. */
  log?: { aviso(mensagem: string, extra?: Record<string, unknown>): void };
  /** Quanto a resposta espera o desfecho do e-mail (padrão `TETO_ENVIO_EMAIL_MS`). */
  tetoEnvioEmailMs?: number;
}

/** Teto de espera pelo desfecho do envio quando a resposta informa `emailEnviado`. */
export const TETO_ENVIO_EMAIL_MS = 15_000;

/**
 * Desfecho do envio ou `false` se estourar o teto. O envio segue em segundo plano; uma falha
 * posterior só vai ao log (via `aposCommit`).
 */
export async function desfechoComTeto(envio: Promise<boolean>, tetoMs: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const estouro = new Promise<boolean>((r) => {
    timer = setTimeout(() => r(false), tetoMs);
  });
  try {
    return await Promise.race([envio, estouro]);
  } finally {
    clearTimeout(timer);
  }
}

/** Rótulo do aviso registrado se um efeito pós-commit falhar; `extra` sem dados sensíveis. */
export interface RotuloDeEfeito {
  mensagem: string;
  extra?: Record<string, unknown>;
}

type EfeitoPendente = { efeito: () => Promise<void>; rotulo: RotuloDeEfeito };

/** Fila por execução de `rodar` (isolada entre chamadas concorrentes da mesma instância). */
const filaDeEfeitos = new AsyncLocalStorage<EfeitoPendente[]>();

/**
 * Base dos casos de uso de identity: guarda as dependências e permite auditar dentro da
 * transação quando o evento depende do caminho percorrido (vários eventos, ator ≠ contexto,
 * desfecho RECUSADO que precisa de commit).
 *
 * Os casos de identity auditam só via `auditar()`; não sobrescreva `eventoDeAuditoria`.
 * Efeitos externos (e-mail) entram por `aposCommit()` e só rodam depois do commit.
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
    await this.auditorDe(cx).registrar({
      ...comPapelDoAtor(ctx, evento),
      ...(ip === undefined ? {} : { ip }),
    });
  }

  /**
   * Agenda um efeito para depois do commit. Só roda se a UoW terminar `ok`; não é aguardado
   * (a resposta não espera o SMTP) e uma falha vira `log.aviso` com o rótulo dado.
   */
  protected aposCommit(efeito: () => Promise<void>, rotulo: RotuloDeEfeito): void {
    const fila = filaDeEfeitos.getStore();
    if (!fila) throw new Error('aposCommit chamado fora de rodar().');
    fila.push({ efeito, rotulo });
  }

  override async rodar(entrada: Entrada, ctx: ContextoExecucao): Promise<Result<Saida>> {
    const fila: EfeitoPendente[] = [];
    const resultado = await filaDeEfeitos.run(fila, () => super.rodar(entrada, ctx));
    if (resultado.ok) for (const pendente of fila) this.disparar(pendente);
    return resultado;
  }

  private disparar({ efeito, rotulo }: EfeitoPendente): void {
    const registrar = (erro: unknown) => {
      const codigo = (erro as { code?: unknown } | null)?.code;
      this.deps.log?.aviso(rotulo.mensagem, {
        ...rotulo.extra,
        erro: erro instanceof Error ? erro.name : typeof erro,
        ...(typeof codigo === 'string' || typeof codigo === 'number' ? { codigo } : {}),
      });
    };
    try {
      efeito().catch(registrar);
    } catch (erro) {
      registrar(erro);
    }
  }
}
