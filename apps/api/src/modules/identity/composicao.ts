import type { MiddlewareHandler } from 'hono';
import { every } from 'hono/combine';
import type { Logger } from 'pino';
import type { CatalogoDePlanos } from '../../application/catalogo-de-planos';
import type { CobrancaDaConta } from '../../application/cobranca-da-conta';
import type { ContadorDeTaxa } from '../../application/contador-de-taxa';
import type { GuardaDeCota } from '../../application/cota';
import type { DadosDoUsuarioDoModulo, RemovedorDeDados } from '../../application/dados-do-usuario';
import type { MailSender } from '../../application/mail';
import type { OnboardingFinanceiro } from '../../application/onboarding';
import type { VigenciaDaAssinatura } from '../../application/vigencia-da-assinatura';
import type { Ambiente } from '../../config/ambiente';
import type { RotasV1 } from '../../infra/http/app';
import { criarChaveDoIp, type ipDoCliente } from '../../infra/http/ip';
import { limitarTaxa } from '../../infra/http/limite-de-taxa';
import type { AutenticadoPorToken } from '../../infra/http/token-api';
import { marcarAcesso } from '../../infra/http/validacao';
import { AuditorPostgres } from '../../infra/postgres/auditor-postgres';
import type { Conexao } from '../../infra/postgres/conexao';
import type { Pool } from '../../infra/postgres/pool';
import { UnitOfWorkPostgres } from '../../infra/postgres/unit-of-work';
import { ok, type Relogio } from '../../shared-kernel';
import { AceitarConvite } from './application/aceitar-convite';
import { AceitarTermos } from './application/aceitar-termos';
import { AjustarLimitesToken } from './application/ajustar-limites-token';
import { AlterarAssinatura } from './application/alterar-assinatura';
import { AlterarPapel } from './application/alterar-papel';
import { AtualizarPlano } from './application/atualizar-plano';
import { BloquearUsuario } from './application/bloquear-usuario';
import {
  ConfirmarCadastro,
  ConsultarCadastroPendente,
  SolicitarCadastro,
} from './application/cadastro-publico';
import { ConfigurarCadastro, ConsultarConfiguracaoCadastro } from './application/configurar-cadastro';
import { ConsultarConvite } from './application/consultar-convite';
import { ConsultarEu } from './application/consultar-eu';
import { ConsultarMetricas } from './application/consultar-metricas';
import { ConsultarMeuPlano } from './application/consultar-meu-plano';
import { ConsultarPainelAdmin } from './application/consultar-painel-admin';
import { ConsultarRedefinicao } from './application/consultar-redefinicao';
import { CriarConvite } from './application/criar-convite';
import { CriarTokenApi } from './application/criar-token-api';
import type { DepsCadastro, DepsIdentity } from './application/deps';
import { DesbloquearUsuario } from './application/desbloquear-usuario';
import { EncerrarOutrasSessoes } from './application/encerrar-outras-sessoes';
import { EncerrarSessao } from './application/encerrar-sessao';
import { Entrar } from './application/entrar';
import { ConsultarEstadoCadastro, faltaAceite } from './application/estado-do-cadastro';
import { ExcluirMinhaConta } from './application/excluir-minha-conta';
import { ExcluirUsuario } from './application/excluir-usuario';
import { ExportarMeusDados } from './application/exportar-meus-dados';
import { GerarLinkRedefinicao } from './application/gerar-link-redefinicao';
import {
  EntrarNaListaDeEspera,
  LiberarListaDeEspera,
  ListarListaDeEspera,
} from './application/lista-de-espera';
import { ListarAuditoria } from './application/listar-auditoria';
import { ListarConvites } from './application/listar-convites';
import { ListarPlanos } from './application/listar-planos';
import { ListarSessoes } from './application/listar-sessoes';
import { ListarTokensApi } from './application/listar-tokens-api';
import { ListarUsuarios } from './application/listar-usuarios';
import { RedefinirSenha } from './application/redefinir-senha';
import { ReemitirConvite } from './application/reemitir-convite';
import { removerConta } from './application/remocao-de-conta';
import { RenovarSessao } from './application/renovar-sessao';
import { RevogarConvite } from './application/revogar-convite';
import { RevogarTokenApi } from './application/revogar-token-api';
import { Sair } from './application/sair';
import { SolicitarAmpliacao } from './application/solicitar-ampliacao';
import { SolicitarRedefinicao } from './application/solicitar-redefinicao';
import { TrocarSenha } from './application/trocar-senha';
import { LIMITES_PADRAO_TOKEN } from './domain/limites-token';
import { autenticar } from './http/autenticar';
import { autenticarToken } from './http/autenticar-token';
import { exigirPermissaoDaRota } from './http/permissao-da-rota';
import { rotasAdmin } from './http/rotas-admin';
import { rotasAuth } from './http/rotas-auth';
import { rotasCadastro } from './http/rotas-cadastro';
import { rotasConvites } from './http/rotas-convites';
import { rotasPlano } from './http/rotas-plano';
import { rotasTokensApi } from './http/rotas-tokens-api';
import { consultarAcesso } from './infra/consultar-acesso';
import { lerUltimaCopiaExterna } from './infra/estado-do-backup';
import { FalhasDeLoginPostgres } from './infra/falhas-de-login-postgres';
import { HasherArgon2 } from './infra/hasher-argon2';
import { VerificadorHCaptcha } from './infra/hcaptcha';
import { EmissorJwt } from './infra/jwt-jose';
import { PlanoRepositorioPostgres } from './infra/plano-repositorio-postgres';
import { criarRepositoriosPostgres } from './infra/repositorios-postgres';
import { carregarTextosLegais } from './infra/textos-legais';
import { criarAcessoTokenApi } from './infra/token-api-acesso';
import { TokensOpacos } from './infra/tokens-opacos';
import { VigenciaDaAssinaturaPostgres } from './infra/vigencia-da-assinatura-postgres';

/** T2-O7: `identity` é dono de `assinatura` e de `plano`; `billing` os alcança só por estas portas. */
export const vigenciaDaAssinatura = (cx: Conexao): VigenciaDaAssinatura =>
  new VigenciaDaAssinaturaPostgres(cx);
export const catalogoDePlanos = (cx: Conexao): CatalogoDePlanos => new PlanoRepositorioPostgres(cx);

export type DepsModuloIdentity = {
  pool: Pool;
  ambiente: Ambiente;
  relogio: Relogio;
  mail: MailSender;
  guarda: GuardaDeCota<Conexao>;
  /** E2: contador dos limites de taxa, o mesmo para todos os módulos. */
  contador: ContadorDeTaxa;
  onboarding: OnboardingFinanceiro<Conexao>;
  /** T2-O7: teste da conta nova e situação da renovação. */
  cobranca: CobrancaDaConta<Conexao>;
  /** Portas dos módulos financeiros na ordem de remoção (montadas pela raiz de composição). */
  dadosDoUsuario: readonly DadosDoUsuarioDoModulo<Conexao>[];
  logger: Logger;
  /** Substitui partes do cadastro público (testes: CAPTCHA e textos). */
  cadastro?: Partial<DepsCadastro>;
  /** Substitui a leitura do marcador de cópia externa do backup (testes). */
  ultimaCopiaExterna?: () => Promise<Date | null>;
};

const QUINZE_MIN_MS = 15 * 60_000;
const UMA_HORA_MS = 60 * 60_000;
const UM_DIA_MS = 24 * UMA_HORA_MS;
/** HU-27: exportações por usuário por hora. */
const LIMITE_EXPORTACAO = 5;
const LIMITE_LOGIN_PADRAO = 10;

/** RNF-04: 10 logins por IP em 15 min. `LIMITE_LOGIN_TESTE` só é honrada com NODE_ENV=test (e2e). */
export function limiteDeLoginEfetivo(a: Pick<Ambiente, 'NODE_ENV' | 'LIMITE_LOGIN_TESTE'>): number {
  return a.NODE_ENV === 'test' && a.LIMITE_LOGIN_TESTE !== undefined
    ? a.LIMITE_LOGIN_TESTE
    : LIMITE_LOGIN_PADRAO;
}

const LIMITE_REQUISICOES_PADRAO = 100;

/** 100 requisições por usuário por minuto. `LIMITE_REQUISICOES_TESTE` só é honrada com NODE_ENV=test (e2e). */
export function limiteDeRequisicoesEfetivo(
  a: Pick<Ambiente, 'NODE_ENV' | 'LIMITE_REQUISICOES_TESTE'>,
): number {
  return a.NODE_ENV === 'test' && a.LIMITE_REQUISICOES_TESTE !== undefined
    ? a.LIMITE_REQUISICOES_TESTE
    : LIMITE_REQUISICOES_PADRAO;
}

export function criarDepsCadastro(
  d: Pick<DepsModuloIdentity, 'ambiente' | 'logger' | 'contador'>,
): DepsCadastro {
  const a = d.ambiente;
  if (a.HCAPTCHA_URL_TESTE !== undefined && a.NODE_ENV !== 'test') {
    d.logger.warn('HCAPTCHA_URL_TESTE ignorada fora de NODE_ENV=test');
  }
  return {
    captcha:
      a.HCAPTCHA_SITE_KEY && a.HCAPTCHA_SECRET
        ? new VerificadorHCaptcha({
            chavePublica: a.HCAPTCHA_SITE_KEY,
            segredo: a.HCAPTCHA_SECRET,
            aviso: (mensagem, extra) => d.logger.warn(extra, mensagem),
            ...(a.NODE_ENV === 'test' && a.HCAPTCHA_URL_TESTE ? { url: a.HCAPTCHA_URL_TESTE } : {}),
          })
        : null,
    textosLegais: carregarTextosLegais(a.TERMOS_CONTROLADOR, a.TERMOS_CONTATO),
    contador: d.contador,
    limites: {
      porEmailDia: a.LIMITE_CADASTRO_EMAIL_DIA,
      porDominioHora: a.LIMITE_CADASTRO_DOMINIO_HORA,
      porProvedorHora: a.LIMITE_CADASTRO_PROVEDOR_HORA,
    },
  };
}

export type ModuloIdentity = {
  montarRotas(v1: RotasV1): void;
  /**
   * `autenticar` + limite de 100 req/min por usuário, com a mesma instância de limite das rotas de
   * identity: os módulos financeiros usam este middleware e compartilham a cota (RNF-04).
   */
  autenticado: MiddlewareHandler;
  /**
   * Token de API + escopo + limites próprios do token (20/min e 300/dia, sem gastar a cota do JWT).
   * Só as rotas de `/agente` o recebem (CA-07, CA-12).
   */
  autenticadoPorToken: AutenticadoPorToken;
  /** Sessão com a permissão da rota (RN-PAP-01) e o limite por usuário: a guarda única das rotas `/admin`. */
  admin: MiddlewareHandler;
  /** RN-COB-08: falta aceitar a versão vigente dos termos ou da privacidade? */
  faltaAceite(cx: Conexao, usuarioId: number): Promise<boolean>;
  temTermos: boolean;
};

export function criarModuloIdentity(d: DepsModuloIdentity): ModuloIdentity {
  const uow = new UnitOfWorkPostgres(d.pool);
  const auditor = (cx: Conexao) => new AuditorPostgres(cx);
  const jwt = new EmissorJwt(d.ambiente.JWT_SECRET, d.relogio);
  const deps: DepsIdentity<Conexao> = {
    repos: criarRepositoriosPostgres,
    relogio: d.relogio,
    hasher: new HasherArgon2(),
    tokens: new TokensOpacos(),
    jwt,
    ultimaCopiaExterna: d.ultimaCopiaExterna ?? (() => lerUltimaCopiaExterna(d.ambiente.BACKUP_ESTADO_DIR)),
    falhasDeLogin: (cx) => new FalhasDeLoginPostgres(cx),
    mail: d.mail,
    guarda: d.guarda,
    onboarding: d.onboarding,
    cobranca: d.cobranca,
    dadosDoUsuario: d.dadosDoUsuario,
    cadastro: { ...criarDepsCadastro(d), ...d.cadastro },
    appUrl: d.ambiente.APP_URL,
    log: { aviso: (mensagem, extra) => d.logger.warn(extra ?? {}, mensagem) },
  };

  const chaveDoIp = criarChaveDoIp(d.logger);

  if (d.ambiente.LIMITE_LOGIN_TESTE !== undefined && d.ambiente.NODE_ENV !== 'test') {
    d.logger.warn('LIMITE_LOGIN_TESTE ignorada fora de NODE_ENV=test');
  }
  if (d.ambiente.LIMITE_REQUISICOES_TESTE !== undefined && d.ambiente.NODE_ENV !== 'test') {
    d.logger.warn('LIMITE_REQUISICOES_TESTE ignorada fora de NODE_ENV=test');
  }
  const { contador } = d;
  const limiteLogin = limitarTaxa({
    contador,
    naFalha: 'FECHAR',
    janelaMs: QUINZE_MIN_MS,
    maximo: limiteDeLoginEfetivo(d.ambiente),
    chave: chaveDoIp('login'),
  });
  const limitePublico = limitarTaxa({
    contador,
    janelaMs: QUINZE_MIN_MS,
    maximo: 30,
    chave: chaveDoIp('pub'),
  });
  // Prefixo próprio: renovação acontece a cada carga de aba e não pode consumir a cota pública.
  const limiteRefresh = limitarTaxa({
    contador,
    janelaMs: QUINZE_MIN_MS,
    maximo: 300,
    chave: chaveDoIp('refresh'),
  });
  // Consultas públicas das telas de cadastro (estado e textos legais).
  const limiteConsultaCadastro = limitarTaxa({
    contador,
    janelaMs: QUINZE_MIN_MS,
    maximo: 120,
    chave: chaveDoIp('cad-consulta'),
  });
  // RN-ABE-02: pedido de cadastro e entrada na lista dividem a cota do IP.
  const limitePedidoCadastro = limitarTaxa({
    contador,
    naFalha: 'FECHAR',
    janelaMs: UMA_HORA_MS,
    maximo: d.ambiente.LIMITE_CADASTRO_IP_HORA,
    chave: chaveDoIp('cad-ip'),
  });
  const limiteConfirmacaoCadastro = limitarTaxa({
    contador,
    naFalha: 'FECHAR',
    janelaMs: UMA_HORA_MS,
    maximo: d.ambiente.LIMITE_CONFIRMACAO_IP_HORA,
    chave: chaveDoIp('cad-confirma'),
  });
  const limiteUsuario = limitarTaxa({
    contador,
    janelaMs: 60_000,
    maximo: limiteDeRequisicoesEfetivo(d.ambiente),
    chave: (c) => {
      const id = c.get('contexto')?.usuarioId;
      return id === undefined ? null : `u:${id}`;
    },
  });
  const limiteExportacao = limitarTaxa({
    contador,
    janelaMs: UMA_HORA_MS,
    maximo: LIMITE_EXPORTACAO,
    chave: (c) => {
      const id = c.get('contexto')?.usuarioId;
      return id === undefined ? null : `exp:${id}`;
    },
  });
  const autenticarReq = autenticar({ jwt, consultarAcesso: (id) => consultarAcesso(d.pool, id) });
  const autenticado = marcarAcesso(every(autenticarReq, limiteUsuario), 'usuario');

  const acessoToken = criarAcessoTokenApi(d.pool);
  const depsToken = {
    tokens: deps.tokens,
    relogio: d.relogio,
    buscarToken: acessoToken.buscarPorHash,
    consultarAcesso: (id: number) => consultarAcesso(d.pool, id),
    registrarUso: acessoToken.registrarUso,
    tokenApiLiberado: async (id: number) => {
      const cx = await d.pool.connect();
      try {
        return (await d.guarda.garantirFuncionalidade(cx, id, 'tokenApi')).ok;
      } finally {
        cx.release();
      }
    },
  };
  const chaveDoToken = (prefixo: string) => (c: Parameters<typeof ipDoCliente>[0]) => {
    const id = c.get('tokenApiId');
    return id === undefined ? null : `${prefixo}:${id}`;
  };
  // Limite por token vindo do dono (`limitesToken`: padrão do papel ou ajuste do admin). Os dois baldes têm
  // prefixos próprios: a cota do token não consome a do usuário no app.
  const limiteTokenMinuto = limitarTaxa({
    contador,
    janelaMs: 60_000,
    maximo: (c) => c.get('limitesToken')?.porMinuto ?? LIMITES_PADRAO_TOKEN.USER.porMinuto,
    chave: chaveDoToken('ta-min'),
  });
  const limiteTokenDia = limitarTaxa({
    contador,
    janelaMs: UM_DIA_MS,
    maximo: (c) => c.get('limitesToken')?.porDia ?? LIMITES_PADRAO_TOKEN.USER.porDia,
    chave: chaveDoToken('ta-dia'),
  });
  // Barra quem tenta credenciais ao acaso: conta por IP antes de procurar o token.
  const limiteTentativasToken = limitarTaxa({
    contador,
    janelaMs: QUINZE_MIN_MS,
    maximo: 300,
    chave: chaveDoIp('ta-ip'),
  });
  const autenticadoPorToken: AutenticadoPorToken = (escopo) =>
    marcarAcesso(
      every(limiteTentativasToken, autenticarToken(depsToken, escopo), limiteTokenMinuto, limiteTokenDia),
      'token',
    );

  const admin = marcarAcesso(every(autenticarReq, limiteUsuario, exigirPermissaoDaRota), 'admin');

  return {
    autenticado,
    autenticadoPorToken,
    admin,
    faltaAceite: (cx, usuarioId) => faltaAceite(deps.repos(cx), deps, usuarioId),
    temTermos: deps.cadastro.textosLegais !== null,
    montarRotas(v1) {
      rotasAuth(v1, {
        entrar: new Entrar(uow, auditor, deps),
        renovar: new RenovarSessao(uow, auditor, deps),
        sair: new Sair(uow, auditor, deps),
        solicitarRedefinicao: new SolicitarRedefinicao(uow, auditor, deps),
        consultarRedefinicao: new ConsultarRedefinicao(uow, auditor, deps),
        redefinirSenha: new RedefinirSenha(uow, auditor, deps),
        trocarSenha: new TrocarSenha(uow, auditor, deps),
        consultarEu: new ConsultarEu(uow, auditor, deps),
        exportarMeusDados: new ExportarMeusDados(uow, auditor, deps),
        excluirMinhaConta: new ExcluirMinhaConta(uow, auditor, deps),
        listarSessoes: new ListarSessoes(uow, auditor, deps),
        encerrarSessao: new EncerrarSessao(uow, auditor, deps),
        encerrarOutrasSessoes: new EncerrarOutrasSessoes(uow, auditor, deps),
        limiteExportacao,
        mail: d.mail,
        limiteLogin,
        limiteRefresh,
        limitePublico,
        autenticado,
      });
      rotasTokensApi(v1, {
        criar: new CriarTokenApi(uow, auditor, deps),
        listar: new ListarTokensApi(uow, auditor, deps),
        revogar: new RevogarTokenApi(uow, auditor, deps),
        autenticado,
        agora: () => d.relogio.agora(),
      });
      rotasPlano(v1, {
        consultar: new ConsultarMeuPlano(uow, auditor, deps),
        ampliacao: new SolicitarAmpliacao(uow, auditor, deps),
        autenticado,
      });
      rotasConvites(v1, {
        consultarConvite: new ConsultarConvite(uow, auditor, deps),
        aceitarConvite: new AceitarConvite(uow, auditor, deps),
        limitePublico,
      });
      rotasCadastro(v1, {
        estado: new ConsultarEstadoCadastro(uow, auditor, deps),
        entrarNaLista: new EntrarNaListaDeEspera(uow, auditor, deps),
        solicitar: new SolicitarCadastro(uow, auditor, deps),
        consultarPendente: new ConsultarCadastroPendente(uow, auditor, deps),
        confirmar: new ConfirmarCadastro(uow, auditor, deps),
        aceitarTermos: new AceitarTermos(uow, auditor, deps),
        textosLegais: deps.cadastro.textosLegais,
        limiteConsulta: limiteConsultaCadastro,
        limitePedido: limitePedidoCadastro,
        limiteConfirmacao: limiteConfirmacaoCadastro,
        autenticado,
      });
      rotasAdmin(v1, {
        consultarCadastro: new ConsultarConfiguracaoCadastro(uow, auditor, deps),
        configurarCadastro: new ConfigurarCadastro(uow, auditor, deps),
        listarEspera: new ListarListaDeEspera(uow, auditor, deps),
        liberarEspera: new LiberarListaDeEspera(uow, auditor, deps),
        listarUsuarios: new ListarUsuarios(uow, auditor, deps),
        bloquear: new BloquearUsuario(uow, auditor, deps),
        desbloquear: new DesbloquearUsuario(uow, auditor, deps),
        alterarPapel: new AlterarPapel(uow, auditor, deps),
        ajustarLimitesToken: new AjustarLimitesToken(uow, auditor, deps),
        excluirUsuario: new ExcluirUsuario(uow, auditor, deps),
        gerarLinkRedefinicao: new GerarLinkRedefinicao(uow, auditor, deps),
        listarConvites: new ListarConvites(uow, auditor, deps),
        criarConvite: new CriarConvite(uow, auditor, deps),
        revogarConvite: new RevogarConvite(uow, auditor, deps),
        reemitirConvite: new ReemitirConvite(uow, auditor, deps),
        listarAuditoria: new ListarAuditoria(uow, auditor, deps),
        consultarPainel: new ConsultarPainelAdmin(uow, auditor, deps),
        consultarMetricas: new ConsultarMetricas(uow, auditor, deps),
        listarPlanos: new ListarPlanos(uow, auditor, deps),
        atualizarPlano: new AtualizarPlano(uow, auditor, deps),
        alterarAssinatura: new AlterarAssinatura(uow, auditor, deps),
        admin,
      });
    },
  };
}

/**
 * Remove a conta pelo id, numa transação, pelo mesmo caminho da exclusão pela API (`removerConta`),
 * sem confirmação de senha nem checagem de último admin: uso operacional (limpeza do e2e).
 * Devolve `false` se o usuário não existe.
 *
 * Só para scripts (`scripts/e2e.ts`). NÃO importe de `http/` nem ligue a uma rota: pula a reautenticação
 * (senha ou e-mail digitado), a regra do último ADMIN e a auditoria dos casos de uso
 * `ExcluirMinhaConta`/`ExcluirUsuario`.
 */
export async function removerContaPorId(
  pool: Pool,
  usuarioId: number,
  dadosDoUsuario: readonly RemovedorDeDados<Conexao>[],
): Promise<boolean> {
  const r = await new UnitOfWorkPostgres(pool).executar(async (cx) => {
    const repos = criarRepositoriosPostgres(cx);
    const usuario = await repos.usuarios.buscarPorIdParaAtualizar(usuarioId);
    if (!usuario) return ok(false);
    await removerConta(cx, usuario, { repos, dadosDoUsuario });
    return ok(true);
  });
  return r.ok && r.valor;
}
