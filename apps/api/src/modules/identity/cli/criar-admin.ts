import { parseArgs } from 'node:util';
import { ContadorDeTaxaEmMemoria } from '../../../infra/contador-de-taxa-memoria';
import { MailSenderNulo } from '../../../infra/mail/mail-nulo';
import { AuditorPostgres } from '../../../infra/postgres/auditor-postgres';
import type { Conexao } from '../../../infra/postgres/conexao';
import { GuardaDeCotaPostgres } from '../../../infra/postgres/guarda-de-cota-postgres';
import type { Pool } from '../../../infra/postgres/pool';
import { UnitOfWorkPostgres } from '../../../infra/postgres/unit-of-work';
import { ErroDeNegocio, type Relogio } from '../../../shared-kernel';
import { OnboardingPostgres } from '../../registry/infra/onboarding-postgres';
import { CriarPrimeiroAdmin } from '../application/criar-primeiro-admin';
import type { DepsIdentity } from '../application/deps';
import { FalhasDeLoginEmMemoria } from '../infra/falhas-de-login-memoria';
import { HasherArgon2 } from '../infra/hasher-argon2';
import { EmissorJwt } from '../infra/jwt-jose';
import { criarRepositoriosPostgres } from '../infra/repositorios-postgres';
import { TokensOpacos } from '../infra/tokens-opacos';

export type DepsCriarAdmin = {
  env: Record<string, string | undefined>;
  lerStdin: () => Promise<string>;
  pool: Pool;
  relogio: Relogio;
  saida: (linha: string) => void;
};

const USO = 'Uso: bun run admin:criar -- --email <e-mail> --nome <nome> [--forcar]';

/** Bootstrap do primeiro ADMIN. A senha vem de ADMIN_SENHA ou da 1ª linha do stdin; nunca é impressa. */
export async function executarCriarAdmin(args: string[], d: DepsCriarAdmin): Promise<number> {
  let valores: { email?: string; nome?: string; forcar?: boolean };
  try {
    valores = parseArgs({
      args,
      options: {
        email: { type: 'string' },
        nome: { type: 'string' },
        forcar: { type: 'boolean', default: false },
      },
      allowPositionals: false,
    }).values;
  } catch {
    d.saida(USO);
    return 1;
  }
  if (!valores.email || !valores.nome) {
    d.saida(USO);
    return 1;
  }

  const senha = d.env.ADMIN_SENHA ?? (await d.lerStdin()).split(/\r?\n/)[0] ?? '';
  const deps: DepsIdentity<Conexao> = {
    repos: criarRepositoriosPostgres,
    relogio: d.relogio,
    hasher: new HasherArgon2(),
    tokens: new TokensOpacos(),
    // Não emite tokens aqui; o EmissorJwt só satisfaz a interface das dependências.
    jwt: new EmissorJwt(crypto.randomUUID() + crypto.randomUUID(), d.relogio),
    ultimaCopiaExterna: async () => null,
    falhasDeLogin: () => new FalhasDeLoginEmMemoria(),
    mail: new MailSenderNulo(),
    // O bootstrap não cria tokens de API; a guarda só existe para satisfazer as dependências.
    guarda: new GuardaDeCotaPostgres(d.relogio),
    onboarding: new OnboardingPostgres(),
    // O primeiro ADMIN não passa por teste nem cobrança.
    cobranca: {
      iniciarTeste: async () => {},
      renovaSozinho: async () => false,
      encerrarRenovacao: async () => false,
    },
    // O bootstrap não exporta nem remove dados financeiros.
    dadosDoUsuario: [],
    // O bootstrap não passa pelo cadastro público.
    cadastro: {
      captcha: null,
      textosLegais: null,
      contador: new ContadorDeTaxaEmMemoria(),
      limites: { porEmailDia: 1, porDominioHora: 1, porProvedorHora: 1 },
    },
    appUrl: d.env.APP_URL ?? 'http://localhost:5173',
  };
  const caso = new CriarPrimeiroAdmin(new UnitOfWorkPostgres(d.pool), (cx) => new AuditorPostgres(cx), deps);
  const r = await caso.rodar(
    { email: valores.email, nome: valores.nome, senha, forcar: valores.forcar ?? false },
    { usuarioId: null, papel: null, requestId: crypto.randomUUID() },
  );
  if (!r.ok) {
    d.saida(r.erro instanceof ErroDeNegocio ? r.erro.mensagem : 'Falha ao criar o administrador.');
    return 1;
  }
  d.saida(`Administrador criado: ${valores.email.trim().toLowerCase()}`);
  return 0;
}

if (import.meta.main) {
  const { criarPool } = await import('../../../infra/postgres/pool');
  const { relogioDoSistema } = await import('../../../shared-kernel');
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL não definida.');
    process.exit(1);
  }
  const pool = criarPool(url, { max: 1 });
  let codigo = 1;
  try {
    codigo = await executarCriarAdmin(process.argv.slice(2), {
      env: process.env,
      lerStdin: () => Bun.stdin.text(),
      pool,
      relogio: relogioDoSistema(process.env.TZ),
      saida: (linha) => console.log(linha),
    });
  } catch {
    console.error('Falha ao criar o administrador.');
  } finally {
    await pool.end();
  }
  process.exit(codigo);
}
