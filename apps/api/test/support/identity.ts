import type { Auditor } from '../../src/application/auditoria';
import type { BaseUseCase, UnidadeDeTrabalho } from '../../src/application/base-use-case';
import type { ContextoAnonimo, ContextoAutenticado } from '../../src/application/contexto';
import type { MailSender } from '../../src/application/mail';
import { dadosDoUsuarioDosModulos } from '../../src/composicao';
import { AuditorPostgres } from '../../src/infra/postgres/auditor-postgres';
import type { Conexao } from '../../src/infra/postgres/conexao';
import type { Pool } from '../../src/infra/postgres/pool';
import { UnitOfWorkPostgres } from '../../src/infra/postgres/unit-of-work';
import type { DepsIdentity } from '../../src/modules/identity/application/deps';
import type { Papel } from '../../src/modules/identity/domain/usuario';
import { FalhasDeLoginPostgres } from '../../src/modules/identity/infra/falhas-de-login-postgres';
import { HasherArgon2 } from '../../src/modules/identity/infra/hasher-argon2';
import { EmissorJwt } from '../../src/modules/identity/infra/jwt-jose';
import { criarRepositoriosPostgres } from '../../src/modules/identity/infra/repositorios-postgres';
import { TokensOpacos } from '../../src/modules/identity/infra/tokens-opacos';
import { OnboardingPostgres } from '../../src/modules/registry/infra/onboarding-postgres';
import type { Relogio } from '../../src/shared-kernel';
import { guardaDeTeste } from './guarda';

export const SEGREDO_JWT_TESTE = 'segredo-de-teste-com-mais-de-32-caracteres';

export class MailFalso implements MailSender {
  disponivel = true;
  enviados: { para: string; assunto: string; texto: string }[] = [];

  async enviar(m: { para: string; assunto: string; texto: string }): Promise<void> {
    this.enviados.push(m);
  }
}

/** SMTP que aceita a conexão e nunca responde. */
export class MailTravado implements MailSender {
  disponivel = true;

  enviar(): Promise<void> {
    return new Promise<void>(() => {});
  }
}

export function montarDepsDeTeste(
  _pool: Pool,
  relogio: Relogio,
  opcoes: { mail?: MailSender; log?: DepsIdentity<Conexao>['log']; tetoEnvioEmailMs?: number } = {},
): DepsIdentity<Conexao> {
  return {
    ...(opcoes.log ? { log: opcoes.log } : {}),
    ...(opcoes.tetoEnvioEmailMs === undefined ? {} : { tetoEnvioEmailMs: opcoes.tetoEnvioEmailMs }),
    repos: criarRepositoriosPostgres,
    relogio,
    guarda: guardaDeTeste,
    hasher: new HasherArgon2(),
    tokens: new TokensOpacos(),
    jwt: new EmissorJwt(SEGREDO_JWT_TESTE, relogio),
    falhasDeLogin: (cx) => new FalhasDeLoginPostgres(cx),
    mail: opcoes.mail ?? new MailFalso(),
    onboarding: new OnboardingPostgres(),
    dadosDoUsuario: dadosDoUsuarioDosModulos(),
    appUrl: 'http://app.teste',
  };
}

type ConstrutorDeCasoDeUso<E, S> = new (
  uow: UnidadeDeTrabalho<Conexao>,
  criarAuditor: (cx: Conexao) => Auditor,
  deps: DepsIdentity<Conexao>,
) => BaseUseCase<E, S, Conexao>;

/** Instancia o caso de uso com a UoW e o auditor PostgreSQL reais. */
export function casoDeUso<E, S>(
  Classe: ConstrutorDeCasoDeUso<E, S>,
  pool: Pool,
  deps: DepsIdentity<Conexao>,
): BaseUseCase<E, S, Conexao> {
  return new Classe(new UnitOfWorkPostgres(pool), (cx) => new AuditorPostgres(cx), deps);
}

export function linkDoUltimoEmail(mail: MailFalso): string {
  const ultimo = mail.enviados.at(-1);
  const link = ultimo?.texto.match(/https?:\/\/\S+/)?.[0];
  if (!link) throw new Error('Nenhum link no último e-mail enviado.');
  return link;
}

export function ctxAnonimo(ip?: string): ContextoAnonimo {
  return { usuarioId: null, papel: null, requestId: crypto.randomUUID(), ...(ip ? { ip } : {}) };
}

export function ctxDe(usuario: { id: number; papel: Papel }, ip?: string): ContextoAutenticado {
  return {
    usuarioId: usuario.id,
    papel: usuario.papel,
    requestId: crypto.randomUUID(),
    ...(ip ? { ip } : {}),
  };
}
