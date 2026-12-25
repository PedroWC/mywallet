import type { Logger } from 'pino';
import type { ContadorDeTaxa } from '../../src/application/contador-de-taxa';
import type { DadosDoUsuarioDoModulo } from '../../src/application/dados-do-usuario';
import type { MailSender } from '../../src/application/mail';
import type { Permissao } from '../../src/application/permissoes';
import { criarModulos, type DepsModulos } from '../../src/composicao';
import { carregarAmbiente } from '../../src/config/ambiente';
import { ContadorDeTaxaEmMemoria } from '../../src/infra/contador-de-taxa-memoria';
import { type AppHono, criarApp } from '../../src/infra/http/app';
import { criarLogger } from '../../src/infra/logger';
import type { Conexao } from '../../src/infra/postgres/conexao';
import { executar } from '../../src/infra/postgres/linhas';
import type { Pool } from '../../src/infra/postgres/pool';
import { UnitOfWorkPostgres } from '../../src/infra/postgres/unit-of-work';
import type { DepsCadastro } from '../../src/modules/identity/application/deps';
import type { Papel, StatusUsuario } from '../../src/modules/identity/domain/usuario';
import { HasherArgon2 } from '../../src/modules/identity/infra/hasher-argon2';
import { EmissorJwt } from '../../src/modules/identity/infra/jwt-jose';
import { UsuarioRepositorioPostgres } from '../../src/modules/identity/infra/usuario-repositorio-postgres';
import type { FaturaFechadaGateway } from '../../src/modules/ledger/application/fatura-gateways';
import { ok, type Relogio, relogioDoSistema } from '../../src/shared-kernel';
import { MailFalso, SEGREDO_JWT_TESTE } from './identity';
import { obterBancoDeTeste } from './postgres';

export type UsuarioDeTeste = { id: number; email: string; nome: string; senha: string; papel: Papel };

export const SENHA_PADRAO_TESTE = 'senha-de-teste-123';

const hasher = new HasherArgon2();
let hashPadrao: Promise<string> | undefined;

function hashDe(senha: string): Promise<string> {
  if (senha !== SENHA_PADRAO_TESTE) return hasher.gerar(senha);
  hashPadrao ??= hasher.gerar(senha);
  return hashPadrao;
}

export async function criarUsuarioDeTeste(
  pool: Pool,
  opcoes: {
    papel?: Papel;
    status?: StatusUsuario;
    senha?: string;
    email?: string;
    nome?: string;
    /** Padrão de teste `FIM_CICLO`: as suítes antigas assumem a regra clássica; o padrão real é `INICIO_CICLO`. */
    convencaoCompetencia?: 'FIM_CICLO' | 'INICIO_CICLO';
  } = {},
): Promise<UsuarioDeTeste> {
  const papel = opcoes.papel ?? 'USER';
  const senha = opcoes.senha ?? SENHA_PADRAO_TESTE;
  const email = (opcoes.email ?? `u-${crypto.randomUUID().slice(0, 8)}@teste.dev`).toLowerCase();
  const nome = opcoes.nome ?? 'Usuário de Teste';
  const senhaHash = await hashDe(senha);
  const r = await new UnitOfWorkPostgres(pool).executar(async (cx) => {
    const repo = new UsuarioRepositorioPostgres(cx);
    const criado = await repo.criar({ email, nome, senhaHash, papel });
    if (!criado.ok) return criado;
    await executar(cx, 'UPDATE parametro_usuario SET convencao_competencia = $1 WHERE usuario_id = $2', [
      opcoes.convencaoCompetencia ?? 'FIM_CICLO',
      criado.valor,
    ]);
    if (opcoes.status && opcoes.status !== 'ATIVO') {
      await repo.atualizarStatus(criado.valor, opcoes.status, new Date());
    }
    return ok(criado.valor);
  });
  if (!r.ok) throw r.erro;
  return { id: r.valor, email, nome, senha, papel };
}

export function emitirAccessToken(u: UsuarioDeTeste, relogio: Relogio = relogioDoSistema()): Promise<string> {
  return new EmissorJwt(SEGREDO_JWT_TESTE, relogio)
    .emitir({ usuarioId: u.id, papel: u.papel })
    .then((t) => t.token);
}

/** Dois usuários comuns (mesmo papel) para provar isolamento entre contas. */
export async function criarDoisUsuarios(
  pool: Pool,
  papel: Papel = 'USER',
): Promise<{ a: UsuarioDeTeste; b: UsuarioDeTeste }> {
  const a = await criarUsuarioDeTeste(pool, { papel, nome: 'Usuária A' });
  const b = await criarUsuarioDeTeste(pool, { papel, nome: 'Usuário B' });
  return { a, b };
}

const ambienteDeTeste = carregarAmbiente({
  DATABASE_URL: 'postgres://u:s@localhost/nao-usado',
  JWT_SECRET: SEGREDO_JWT_TESTE,
  APP_URL: 'http://app.teste',
});

/**
 * Linhas de erro (nível error) dos apps de teste sem logger próprio: mostram a causa de um 500.
 * Guarda só as últimas `MAX_ERROS` (não acumula entre arquivos); cada linha tem um número absoluto.
 * Uso: `const marca = marcaDeErros();` antes da requisição e `errosDoApp(marca)` depois.
 */
const MAX_ERROS = 200;
const errosRegistrados: { n: number; linha: string }[] = [];
let totalDeErros = 0;
function registrarErro(linha: string): void {
  errosRegistrados.push({ n: totalDeErros++, linha });
  if (errosRegistrados.length > MAX_ERROS) errosRegistrados.shift();
}
/** Número do próximo erro: marca o início de uma requisição. */
export const marcaDeErros = (): number => totalDeErros;
/** Só os erros registrados desde `marca` (por padrão, os retidos). */
export const errosDoApp = (marca = 0): string =>
  errosRegistrados
    .filter((e) => e.n >= marca)
    .map((e) => e.linha)
    .join('\n');

type OpcoesDoApp = {
  relogio?: Relogio;
  mail?: MailSender;
  faturaFechada?: (cx: Conexao, usuarioId: number) => FaturaFechadaGateway;
  /** Portas de dados dos módulos (ex.: um removedor que falha, para o rollback). */
  dadosDoUsuario?: readonly DadosDoUsuarioDoModulo<Conexao>[];
  /** Padrão: contador próprio de cada app, para um teste não gastar a cota do outro. */
  contador?: ContadorDeTaxa;
  /** Partes do cadastro público (ex.: `cadastroPronto()`); padrão: não configurado. */
  cadastro?: Partial<DepsCadastro>;
  ultimaCopiaExterna?: () => Promise<Date | null>;
  /** Gateway e fornecedor da cobrança (T2-O7); padrão: não configurados. */
  cobranca?: DepsModulos['cobranca'];
  /** Logger próprio (ex.: capturando a saída para provar o que vai ao log). */
  logger?: Logger;
};

/** App Hono completo (módulo identity real) sobre o PostgreSQL de teste. */
export async function criarAppDeTeste(opcoes: OpcoesDoApp = {}): Promise<AppHono> {
  return (await criarModulosDeTeste(opcoes)).app;
}

/** O mesmo app, com os módulos à mão (ex.: para rodar as rotinas de cobrança no teste). */
export async function criarModulosDeTeste(opcoes: OpcoesDoApp = {}) {
  const { pool } = await obterBancoDeTeste();
  const relogio = opcoes.relogio ?? relogioDoSistema();
  const logger = opcoes.logger ?? criarLogger('error', { write: (l: string) => registrarErro(l.trim()) });
  const modulos = criarModulos({
    pool,
    ambiente: ambienteDeTeste,
    relogio,
    mail: opcoes.mail ?? new MailFalso(),
    logger,
    contador: opcoes.contador ?? new ContadorDeTaxaEmMemoria(),
    ...(opcoes.ultimaCopiaExterna ? { ultimaCopiaExterna: opcoes.ultimaCopiaExterna } : {}),
    ...(opcoes.cadastro ? { cadastro: opcoes.cadastro } : {}),
    ...(opcoes.faturaFechada ? { faturaFechada: opcoes.faturaFechada } : {}),
    ...(opcoes.dadosDoUsuario ? { dadosDoUsuario: opcoes.dadosDoUsuario } : {}),
    ...(opcoes.cobranca ? { cobranca: opcoes.cobranca } : {}),
  });
  const app = criarApp({
    logger,
    prontidao: async () => true,
    relogio,
    montarRotasV1: modulos.montarRotasV1,
  });
  return { app, modulos };
}

/**
 * Usar em todo endpoint novo: B recebe 404 nos recursos de A (RNF-05). Para os endpoints
 * financeiros, ver o helper genérico `isolamento.ts` (esperarNaoEncontradoIndistinguivel).
 * Aqui, as rotas de administração: USER (A) recebe 403 e nada muda em B (RN-USR-08).
 */
export const ROTAS_ADMIN: ReadonlyArray<{
  metodo: string;
  /** RN-PAP-01: escrita aqui à mão, a partir da tabela da spec, para conferir a do código. */
  permissao: Permissao;
  caminho: (alvoId: number) => string;
  corpo?: unknown;
}> = [
  { metodo: 'GET', permissao: 'CONTAS_VER', caminho: () => '/admin/usuarios' },
  { metodo: 'POST', permissao: 'CONTAS_ATENDER', caminho: (id) => `/admin/usuarios/${id}/bloquear` },
  { metodo: 'POST', permissao: 'CONTAS_ATENDER', caminho: (id) => `/admin/usuarios/${id}/desbloquear` },
  {
    metodo: 'PUT',
    permissao: 'SISTEMA',
    caminho: (id) => `/admin/usuarios/${id}/papel`,
    corpo: { papel: 'ADMIN' },
  },
  {
    metodo: 'PUT',
    permissao: 'SISTEMA',
    caminho: (id) => `/admin/usuarios/${id}/limites-token`,
    corpo: { porMinuto: 5, porDia: null },
  },
  { metodo: 'POST', permissao: 'CONTAS_ATENDER', caminho: (id) => `/admin/usuarios/${id}/link-redefinicao` },
  {
    metodo: 'POST',
    permissao: 'SISTEMA',
    caminho: (id) => `/admin/usuarios/${id}/excluir`,
    corpo: { email: 'x@x.dev' },
  },
  { metodo: 'GET', permissao: 'SISTEMA', caminho: () => '/admin/convites' },
  {
    metodo: 'POST',
    permissao: 'SISTEMA',
    caminho: () => '/admin/convites',
    corpo: { email: `convite-isolamento-${crypto.randomUUID().slice(0, 8)}@teste.dev` },
  },
  { metodo: 'POST', permissao: 'SISTEMA', caminho: (id) => `/admin/convites/${id}/revogar` },
  {
    metodo: 'POST',
    permissao: 'SISTEMA',
    caminho: (id) => `/admin/convites/${id}/reemitir`,
    corpo: { validadeDias: 7 },
  },
  { metodo: 'GET', permissao: 'SISTEMA', caminho: () => '/admin/auditoria' },
  { metodo: 'GET', permissao: 'SISTEMA', caminho: () => '/admin/painel' },
  { metodo: 'GET', permissao: 'METRICAS_VER', caminho: () => '/admin/metricas' },
  { metodo: 'GET', permissao: 'SISTEMA', caminho: () => '/admin/planos' },
  {
    metodo: 'PUT',
    permissao: 'SISTEMA',
    caminho: () => '/admin/planos/1',
    corpo: { nome: 'X', ativo: true, padrao: false, limites: {}, motivo: 'teste' },
  },
  {
    metodo: 'PUT',
    permissao: 'SISTEMA',
    caminho: (id) => `/admin/usuarios/${id}/assinatura`,
    corpo: { planoId: 1, status: 'ATIVA', limitesExtra: {}, motivo: 'teste' },
  },
  { metodo: 'GET', permissao: 'SISTEMA', caminho: () => '/admin/cadastro' },
  {
    metodo: 'PUT',
    permissao: 'SISTEMA',
    caminho: () => '/admin/cadastro',
    corpo: { modo: 'FECHADO', limiteUsuarios: 1 },
  },
  { metodo: 'GET', permissao: 'SISTEMA', caminho: () => '/admin/cobranca' },
  {
    metodo: 'PUT',
    permissao: 'SISTEMA',
    caminho: () => '/admin/cobranca',
    corpo: { vendaAtiva: false, diasTeste: 14, planoTesteId: null, diasCarencia: 7 },
  },
  { metodo: 'GET', permissao: 'COBRANCAS_VER', caminho: () => '/admin/cobrancas' },
  {
    metodo: 'POST',
    permissao: 'PAGAMENTO_REGISTRAR',
    caminho: (id) => `/admin/usuarios/${id}/pagamentos`,
    corpo: { planoId: 1, valorCentavos: 100, recebidoEm: '2026-01-01T00:00:00Z' },
  },
  { metodo: 'GET', permissao: 'SISTEMA', caminho: () => '/admin/cupons' },
  {
    metodo: 'POST',
    permissao: 'SISTEMA',
    caminho: () => '/admin/cupons',
    corpo: { codigo: 'ISOLAMENTO', dias: 1 },
  },
  { metodo: 'PATCH', permissao: 'SISTEMA', caminho: () => '/admin/cupons/1', corpo: { ativo: false } },
  { metodo: 'GET', permissao: 'SISTEMA', caminho: () => '/admin/lista-de-espera' },
  {
    metodo: 'POST',
    permissao: 'SISTEMA',
    caminho: () => '/admin/lista-de-espera/liberar',
    corpo: { ids: ['1'] },
  },
];
