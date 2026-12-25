/**
 * `bun run test:e2e`: Playwright ponta a ponta contra a API real (`apps/api/src/main.ts`) e o Vite.
 *
 * 1. Sobe UM PostgreSQL de teste (ou usa `POSTGRES_TEST_URL`) e aplica as migrações.
 * 2. Cria um ADMIN descartável (com onboarding) e repassa e-mail/senha aos specs por variáveis.
 * 3. API em :3100 com NODE_ENV=test e LIMITE_LOGIN_TESTE=1000 e LIMITE_REQUISICOES_TESTE=1000; Vite em :5174 com proxy para ela.
 *    Cadastro público (T2-O6): SMTP e verificador do hCaptcha falsos, só em 127.0.0.1, e termos de teste já
 *    aceitos pelo ADMIN. As mensagens recebidas ficam em `E2E_CAIXA_DE_EMAIL/<destinatário>`.
 *    Cobrança (T2-O7): Mercado Pago falso em 127.0.0.1, com página de pagamento; a venda começa desligada.
 * 4. Roda o Playwright e sai com o código dele.
 * 5. Em `finally` (inclusive Ctrl+C) mata os processos, fecha o pool e para o contêiner.
 *
 * Com `POSTGRES_TEST_URL`, só aceita host local (ou `E2E_PERMITIR_BANCO_EXTERNO=1`) e, no `finally`,
 * remove o usuário e2e criado, para não deixar um ADMIN com senha conhecida num banco que fica.
 *
 * API, Vite e Playwright são executados pelos binários (um processo cada, sem `bun run` no meio),
 * para que o sinal de término chegue a quem segura a porta e nada fique órfão.
 */
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { removerContaPorId } from '../apps/api/src/composicao';
import { executarCriarAdmin } from '../apps/api/src/modules/identity/cli/criar-admin';
import { AceitesRepositorioPostgres } from '../apps/api/src/modules/identity/infra/cadastro-repositorio-postgres';
import { carregarTextosLegais } from '../apps/api/src/modules/identity/infra/textos-legais';
import { relogioDoSistema } from '../apps/api/src/shared-kernel';
import { iniciarMercadoPagoFalso, TOKEN_FALSO } from '../apps/api/test/support/mercado-pago-falso';
import {
  consultar,
  IMAGEM_POSTGRES,
  obterBancoDeTeste,
  pararBancoDeTeste,
} from '../apps/api/test/support/postgres';
import { iniciarSmtpFalso } from '../apps/api/test/support/smtp-falso';
import { validarBancoDeE2e } from './banco-e2e';

const RAIZ = join(import.meta.dir, '..');
const PORTA_API = 3100;
const PORTA_WEB = 5174;
const URL_API = `http://localhost:${PORTA_API}`;
const URL_WEB = `http://localhost:${PORTA_WEB}`;

/** Quem "oferece" os termos no e2e; com os dois preenchidos os textos legais passam a valer. */
const TERMOS_DE_TESTE = { controlador: 'Extrato de teste', contato: 'contato@teste.dev' };

type Processo = ReturnType<typeof Bun.spawn>;

function bancosLigados(): string {
  const r = Bun.spawnSync([
    'docker',
    'ps',
    '--filter',
    `ancestor=${IMAGEM_POSTGRES}`,
    '--format',
    '{{.Names}}',
  ]);
  return r.stdout.toString().trim().split('\n').filter(Boolean).join(', ') || 'nenhum';
}

/** Espera `url` responder 200; falha se o processo morrer antes ou o prazo acabar. */
async function esperarPronto(nome: string, url: string, processo: Processo, prazoMs: number): Promise<void> {
  const limite = Date.now() + prazoMs;
  let morreu = false;
  void processo.exited.then(() => {
    morreu = true;
  });
  while (Date.now() < limite) {
    if (morreu) throw new Error(`${nome} terminou antes de ficar pronto (código ${processo.exitCode}).`);
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(2_000) });
      if (r.status === 200) return;
    } catch {
      // ainda subindo
    }
    await Bun.sleep(500);
  }
  throw new Error(`${nome} não respondeu 200 em ${url} dentro de ${prazoMs / 1000} s.`);
}

type PoolDeTeste = Awaited<ReturnType<typeof obterBancoDeTeste>>['pool'];

/**
 * Remove o usuário e2e de um banco que não é descartável, pelo mesmo caminho da exclusão de conta
 * (`removerContaPorId`: todos os módulos, sessões, links, convites e o usuário, numa transação).
 */
async function removerUsuarioE2e(pool: PoolDeTeste, email: string): Promise<void> {
  const linhas = await consultar<{ ID: number }>(pool, 'SELECT id FROM usuario WHERE email = :email', {
    email,
  });
  const id = linhas[0]?.ID;
  if (id === undefined) return;
  await removerContaPorId(pool, id);
}

/** Sem isto o ADMIN pararia na tela de aceite dos termos em todos os specs. */
async function aceitarTermosDoAdmin(pool: PoolDeTeste, email: string): Promise<void> {
  const textos = carregarTextosLegais(TERMOS_DE_TESTE.controlador, TERMOS_DE_TESTE.contato);
  const [u] = await consultar<{ ID: number }>(pool, 'SELECT id FROM usuario WHERE email = :email', { email });
  if (!textos || !u) throw new Error('Não foi possível aceitar os termos pelo admin de e2e.');
  const versoes = { TERMOS: textos.TERMOS.versao, PRIVACIDADE: textos.PRIVACIDADE.versao };
  const cx = await pool.connect();
  try {
    await new AceitesRepositorioPostgres(cx).registrar(u.ID, versoes, new Date());
  } finally {
    cx.release();
  }
}

async function encerrar(processo: Processo | undefined): Promise<void> {
  if (!processo || processo.exitCode !== null || processo.signalCode !== null) return;
  processo.kill('SIGTERM');
  const saiu = await Promise.race([processo.exited.then(() => true), Bun.sleep(10_000).then(() => false)]);
  if (!saiu) {
    processo.kill('SIGKILL');
    await processo.exited;
  }
}

export type OpcoesE2e = {
  /** Configuração do Playwright, relativa à raiz do repositório. */
  config?: string;
  /** `dev`: servidor do Vite. `preview`: o build de `apps/web/dist`, que precisa existir. */
  web?: 'dev' | 'preview';
  /** Nome do comando nas mensagens de erro. */
  rotulo?: string;
};

export async function main({
  config = 'apps/web/playwright.config.ts',
  web: modoWeb = 'dev',
  rotulo = 'test:e2e',
}: OpcoesE2e = {}): Promise<number> {
  const processos: Processo[] = [];
  let playwright: Processo | undefined;
  let interrompido = false;
  const aoSinal = (sinal: NodeJS.Signals) => {
    interrompido = true;
    playwright?.kill(sinal);
  };
  process.on('SIGINT', aoSinal);
  process.on('SIGTERM', aoSinal);

  const smtp = iniciarSmtpFalso();
  const mercadoPago = iniciarMercadoPagoFalso(relogioDoSistema('America/Campo_Grande'));
  // Só o e2e fala com ele: confere o token do hCaptcha e entrega o texto dos e-mails recebidos.
  const apoio = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(req) {
      const caminho = decodeURIComponent(new URL(req.url).pathname);
      if (caminho === '/siteverify') {
        const token = new URLSearchParams(await req.text()).get('response');
        return Response.json({ success: token === 'captcha-ok' });
      }
      const para = caminho.replace('/email/', '');
      return new Response(smtp.mensagens.filter((m) => m.para === para).at(-1)?.texto ?? '');
    },
  });
  const urlExterna = process.env.POSTGRES_TEST_URL;
  let limpeza: { pool: PoolDeTeste; email: string } | undefined;
  try {
    if (urlExterna) {
      const recusa = validarBancoDeE2e(urlExterna, process.env);
      if (recusa) throw new Error(recusa);
    }
    let banco: Awaited<ReturnType<typeof obterBancoDeTeste>>;
    try {
      banco = await obterBancoDeTeste();
    } catch (e) {
      console.error(
        [
          'O PostgreSQL de teste não ficou pronto.',
          `Contêineres PostgreSQL ligados agora: ${bancosLigados()}.`,
          'Confira se o Docker está rodando ou aponte POSTGRES_TEST_URL para um PostgreSQL ligado.',
        ].join('\n'),
      );
      throw e;
    }
    if (interrompido) return 130;

    const email = `e2e-${crypto.randomUUID().slice(0, 8)}@teste.dev`;
    const senha = `E2e-${randomBytes(18).toString('base64url')}`;
    if (urlExterna) limpeza = { pool: banco.pool, email };
    const saidaAdmin: string[] = [];
    const criado = await executarCriarAdmin(['--email', email, '--nome', 'Pessoa E2E', '--forcar'], {
      env: { ADMIN_SENHA: senha },
      lerStdin: async () => '',
      pool: banco.pool,
      relogio: relogioDoSistema('America/Campo_Grande'),
      saida: (linha) => saidaAdmin.push(linha),
    });
    if (criado !== 0) throw new Error(`Falha ao criar o admin de e2e: ${saidaAdmin.join(' ')}`);
    await aceitarTermosDoAdmin(banco.pool, email);

    // --no-env-file: só as variáveis abaixo valem (nada de SMTP ou banco vindos de um .env local).
    const api = Bun.spawn([process.execPath, '--no-env-file', 'apps/api/src/main.ts'], {
      cwd: RAIZ,
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        DATABASE_URL: banco.url,
        JWT_SECRET: randomBytes(36).toString('base64url'), // 48 caracteres
        NODE_ENV: 'test',
        LIMITE_LOGIN_TESTE: '1000',
        LIMITE_REQUISICOES_TESTE: '1000',
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: String(smtp.porta),
        SMTP_FROM: 'Extrato <nao-responda@teste.dev>',
        HCAPTCHA_SITE_KEY: 'chave-de-teste',
        HCAPTCHA_SECRET: 'segredo-de-teste',
        HCAPTCHA_URL_TESTE: `http://127.0.0.1:${apoio.port}/siteverify`,
        TERMOS_CONTROLADOR: TERMOS_DE_TESTE.controlador,
        TERMOS_CONTATO: TERMOS_DE_TESTE.contato,
        MP_ACCESS_TOKEN: TOKEN_FALSO,
        MP_WEBHOOK_SECRET: randomBytes(24).toString('hex'),
        MP_URL_TESTE: mercadoPago.url,
        FORNECEDOR_NOME: 'Extrato de teste',
        FORNECEDOR_DOCUMENTO: '00.000.000/0001-00',
        FORNECEDOR_ENDERECO: 'Rua de Teste, 1, Campo Grande/MS',
        PORT: String(PORTA_API),
        APP_URL: URL_WEB,
        LOG_LEVEL: 'warn',
      },
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    processos.push(api);
    await esperarPronto('API', `${URL_API}/ready`, api, 120_000);
    if (interrompido) return 130;

    const web = Bun.spawn(
      [
        join(RAIZ, 'apps/web/node_modules/.bin/vite'),
        ...(modoWeb === 'preview' ? ['preview'] : []),
        '--port',
        String(PORTA_WEB),
        '--strictPort',
      ],
      {
        cwd: join(RAIZ, 'apps/web'),
        env: { ...process.env, VITE_API_ALVO: URL_API },
        stdio: ['ignore', 'ignore', 'inherit'],
      },
    );
    processos.push(web);
    await esperarPronto('Vite', URL_WEB, web, 60_000);
    if (interrompido) return 130;

    // Argumentos extras vão ao Playwright: `bun run test:e2e sem-rolagem` roda só os specs que casam.
    const filtros = process.argv.slice(2);
    playwright = Bun.spawn([join(RAIZ, 'node_modules/.bin/playwright'), 'test', '-c', config, ...filtros], {
      cwd: RAIZ,
      env: {
        ...process.env,
        E2E_BASE_URL: URL_WEB,
        E2E_EMAIL: email,
        E2E_SENHA: senha,
        E2E_CAIXA_DE_EMAIL: `http://127.0.0.1:${apoio.port}/email`,
      },
      stdio: ['inherit', 'inherit', 'inherit'],
    });
    return await playwright.exited;
  } catch (e) {
    console.error(`${rotulo} falhou:`, e instanceof Error ? e.message : e);
    return 1;
  } finally {
    await encerrar(playwright);
    for (const p of processos.reverse()) await encerrar(p);
    if (limpeza) {
      await removerUsuarioE2e(limpeza.pool, limpeza.email).catch((e) =>
        console.error('Não foi possível remover o usuário e2e:', e instanceof Error ? e.message : e),
      );
    }
    smtp.parar();
    await mercadoPago.parar();
    await apoio.stop(true);
    await pararBancoDeTeste();
    process.off('SIGINT', aoSinal);
    process.off('SIGTERM', aoSinal);
  }
}

if (import.meta.main) {
  process.exit(await main());
}
