import type { Limites, OrigemDaAssinatura, Result, SituacaoDeCota } from '../../../shared-kernel';
import type {
  AceiteDeTermo,
  CadastroPendente,
  ConfiguracaoCadastro,
  EntradaNaLista,
  ModoCadastro,
  TipoDeTermo,
} from './cadastro';
import type { Convite } from './convite';
import type { ConsultaMetricas } from './metricas';
import type { Assinatura, AssinaturaComPlano, DadosDoPlano, Plano, UsoDeCota } from './plano';
import type { EscopoTokenApi, TokenApi } from './token-api';
import type { Papel, StatusUsuario, Usuario } from './usuario';

export type AjusteDeLimitesToken = { porMinuto: number | null; porDia: number | null };

export interface RepositorioUsuarios {
  buscarPorEmail(email: string): Promise<Usuario | null>;
  buscarPorId(id: number): Promise<Usuario | null>;
  /** SELECT ... FOR UPDATE. */
  buscarPorIdParaAtualizar(id: number): Promise<Usuario | null>;
  existeEmail(email: string): Promise<boolean>;
  existeAdmin(): Promise<boolean>;
  /** Trava (FOR UPDATE) e devolve os ids dos administradores ativos. */
  travarAdminsAtivos(): Promise<number[]>;
  /** Insere também `parametro_usuario`; e-mail duplicado vira `emailJaCadastrado()`. */
  criar(d: { email: string; nome: string; senhaHash: string; papel: Papel }): Promise<Result<number>>;
  registrarFalhaLogin(id: number, falhas: number, bloqueadoAte: Date | null): Promise<void>;
  /** Zera falhas e bloqueio e grava `ultimo_login_em`. */
  registrarLoginOk(id: number, agora: Date): Promise<void>;
  registrarAcesso(id: number, agora: Date): Promise<void>;
  /** Zera falhas e bloqueio. */
  atualizarSenha(id: number, senhaHash: string, agora: Date): Promise<void>;
  atualizarStatus(id: number, status: StatusUsuario, agora: Date): Promise<void>;
  /** M-07: o access token emitido antes de `corte` deixa de valer. Nunca recua um corte mais recente. */
  invalidarAccessTokens(id: number, corte: Date): Promise<void>;
  atualizarPapel(id: number, papel: Papel, agora: Date): Promise<void>;
  /** Ajuste individual dos limites do token de API; `null` = padrão do papel. */
  lerLimitesToken(id: number): Promise<AjusteDeLimitesToken>;
  listarAjustesDeLimitesToken(): Promise<Map<number, AjusteDeLimitesToken>>;
  atualizarLimitesToken(id: number, ajuste: AjusteDeLimitesToken, agora: Date): Promise<void>;
  /** Ordenado por nome. */
  listar(): Promise<Usuario[]>;
  /** RF-CFG-03: remove a linha; as FKs restantes caem em cascata ou viram NULL. */
  excluir(id: number): Promise<void>;
}

export interface RepositorioConvites {
  criar(d: {
    email: string;
    papel: Papel;
    tokenHash: string;
    expiraEm: Date;
    criadoPor: number;
  }): Promise<Convite>;
  buscarPorId(id: number): Promise<Convite | null>;
  buscarPorTokenHash(hash: string): Promise<Convite | null>;
  /** `excetoId`: ignora este convite (reemissão do próprio). */
  existePendente(email: string, agora: Date, excetoId?: number): Promise<boolean>;
  /** `criado_em DESC`. */
  listar(): Promise<Convite[]>;
  /** Só se `usado_em IS NULL AND revogado_em IS NULL`; devolve se revogou. */
  revogar(id: number, agora: Date): Promise<boolean>;
  /** Zera `revogado_em`. */
  reemitir(id: number, d: { tokenHash: string; expiraEm: Date }): Promise<Convite>;
  /** Só se `usado_em IS NULL AND revogado_em IS NULL`; devolve se marcou. */
  marcarUsado(id: number, usuarioId: number, agora: Date): Promise<boolean>;
  /** RF-CFG-03: o convite aceito pelo usuário e os demais para o e-mail dele (`usuario_id = :id OR email = :email`). */
  excluirDoUsuario(usuarioId: number, email: string): Promise<void>;
}

export interface RefreshToken {
  readonly id: number;
  readonly usuarioId: number;
  readonly familiaId: string;
  readonly tokenHash: string;
  readonly expiraEm: Date;
  readonly usadoEm: Date | null;
  readonly revogadoEm: Date | null;
  readonly userAgent: string | null;
}

/** RF-AUT-08: uma sessão = uma família de refresh tokens (o token vivo da família dá o último uso). */
export interface SessaoAtivaLinha {
  familiaId: string;
  criadaEm: Date;
  ultimoUsoEm: Date;
  userAgent: string | null;
}

export interface RepositorioRefreshTokens {
  criar(d: {
    usuarioId: number;
    familiaId: string;
    tokenHash: string;
    expiraEm: Date;
    userAgent: string | null;
    ip: string | null;
  }): Promise<void>;
  buscarPorHash(hash: string): Promise<RefreshToken | null>;
  /** Condicional em `usado_em IS NULL AND revogado_em IS NULL`. */
  consumir(id: number, agora: Date): Promise<boolean>;
  revogarFamilia(familiaId: string, agora: Date): Promise<number>;
  revogarTodasDoUsuario(usuarioId: number, agora: Date, exceto?: { familiaId: string }): Promise<number>;
  excluirDoUsuario(usuarioId: number): Promise<void>;
  /** Uma por família com token vivo (`usado_em` e `revogado_em` nulos, não expirado); `ultimoUsoEm DESC`. */
  listarAtivasDoUsuario(usuarioId: number, agora: Date): Promise<SessaoAtivaLinha[]>;
  /** Só famílias do usuário: 0 linhas = inexistente, alheia ou já encerrada. */
  revogarFamiliaDoUsuario(usuarioId: number, familiaId: string, agora: Date): Promise<number>;
}

export interface ResetSenha {
  readonly id: number;
  readonly usuarioId: number;
  readonly expiraEm: Date;
  readonly usadoEm: Date | null;
}

export interface RepositorioResetSenha {
  criar(d: { usuarioId: number; tokenHash: string; expiraEm: Date }): Promise<void>;
  invalidarPendentes(usuarioId: number, agora: Date): Promise<void>;
  buscarPorHash(hash: string): Promise<ResetSenha | null>;
  consumir(id: number, agora: Date): Promise<boolean>;
  excluirDoUsuario(usuarioId: number): Promise<void>;
}

export interface RegistroAuditoria {
  readonly id: number;
  readonly criadoEm: Date;
  readonly acao: string;
  readonly ator: { id: number; nome: string } | null;
  readonly alvo: { id: number; nome: string } | null;
  readonly ip: string | null;
  readonly detalhe: Record<string, unknown> | null;
}

/** Expurgo de dados pessoais na trilha de auditoria (RF-CFG-03): a trilha fica só com ids. */
export interface ExpurgoAuditoria {
  /**
   * Na transação da exclusão: anula o `detalhe` dos eventos de convite que guardam o e-mail do
   * usuário e o `ip` dos eventos em que ele é ator ou alvo.
   */
  anonimizarUsuario(usuarioId: number, email: string): Promise<void>;
}

export interface ConsultaAuditoria {
  listar(p: { pagina: number; tamanho: number }): Promise<{ itens: RegistroAuditoria[]; total: number }>;
}

/** Painel operacional (9c): só contagens e textos técnicos; nada financeiro nem de pessoa (D-04, RN-USR-08). */
export interface PainelOperacional {
  usuarios: { ativos: number; bloqueados: number; administradores: number };
  convites: { pendentes: number; expirados: number };
  /** Últimos 30 dias, do mais antigo ao de hoje, com zeros nos dias sem registro. */
  importacoes: { dia: string; concluidas: number; falhas: number }[];
  erros: { dia: string; total: number }[];
  /** Agrupados por mensagem, origem e rota; do dia pedido ou dos últimos 30 dias. */
  grupos: { mensagem: string; origem: string; rota: string | null; total: number; ultimoEm: Date }[];
  errosUltimas24h: number;
  importacoesFalhas7d: number;
  /** E1: envios de e-mail que falharam de vez nas últimas 24 horas. */
  emailFalhas24h: number;
  /** T2-O7: pagamentos do serviço que precisam de atenção (só a contagem). */
  pagamentosFalhando: number;
}

export interface ConsultaPainel {
  consultar(p: { agora: Date; dia: string | null }): Promise<PainelOperacional>;
}

export interface RepositorioTokensApi {
  criar(d: {
    usuarioId: number;
    nome: string;
    prefixo: string;
    tokenHash: string;
    escopos: readonly EscopoTokenApi[];
    expiraEm: Date;
  }): Promise<TokenApi>;
  /** Credencial: a busca é pelo hash, sem filtro de dono (o dono vem da linha). */
  buscarPorHash(hash: string): Promise<TokenApi | null>;
  /** `criado_em DESC`, só do usuário (CA-02). */
  listarDoUsuario(usuarioId: number): Promise<TokenApi[]>;
  /** Só se for do usuário e ainda não revogado: 0 linhas = inexistente, alheio ou já revogado (CA-04). */
  revogar(usuarioId: number, id: number, agora: Date): Promise<boolean>;
  /** Revoga os tokens ainda ativos do usuário (bloqueio e redefinição de senha); devolve quantos. */
  revogarTodosDoUsuario(usuarioId: number, agora: Date): Promise<number>;
  /** Grava `ultimo_uso_em` no máximo uma vez por minuto, para não escrever a cada requisição. */
  registrarUso(id: number, agora: Date): Promise<void>;
}

/** T2-O6: modo do cadastro, lista de espera e pedidos de cadastro. Dados de conta, nunca financeiros. */
export interface RepositorioCadastro {
  lerConfiguracao(): Promise<ConfiguracaoCadastro>;
  /** SELECT ... FOR UPDATE: serializa a mudança de modo e a conferência do teto. */
  travarConfiguracao(): Promise<ConfiguracaoCadastro>;
  atualizarConfiguracao(
    d: { modo: ModoCadastro; limiteUsuarios: number | null; atualizadoPor: number | null },
    agora: Date,
  ): Promise<void>;
  /** Contas ativas e bloqueadas; convite pendente não conta. */
  contarContas(): Promise<number>;
  contarAguardando(): Promise<number>;
  /** E-mail repetido não muda nada. */
  entrarNaLista(email: string, versaoAceita: string, agora: Date): Promise<void>;
  /** Só quem aguarda, do mais antigo ao mais novo. */
  listarEspera(limite: number): Promise<EntradaNaLista[]>;
  /** SELECT ... FOR UPDATE dos que ainda aguardam entre os ids. */
  travarAguardando(ids: readonly number[]): Promise<EntradaNaLista[]>;
  marcarLiberados(ids: readonly number[], agora: Date): Promise<void>;
  criarPendente(d: Omit<CadastroPendente, 'id' | 'usadoEm'> & { tokenHash: string }): Promise<void>;
  /** Pelo hash do token: quem tem o link é quem pediu. */
  buscarPendente(tokenHash: string): Promise<CadastroPendente | null>;
  /** Condicional em `usado_em IS NULL`; devolve se consumiu. */
  consumirPendente(id: number, agora: Date): Promise<boolean>;
  /** Exclusão da conta: apaga a linha da lista e os pedidos do e-mail (RN-USR-12). */
  excluirDoEmail(email: string): Promise<void>;
}

export interface RepositorioAceites {
  /** Aceite já registrado não duplica; devolve quantos entraram. */
  registrar(usuarioId: number, versoes: Record<TipoDeTermo, string>, agora: Date): Promise<number>;
  aceitou(usuarioId: number, versoes: Record<TipoDeTermo, string>): Promise<boolean>;
  listarDoUsuario(usuarioId: number): Promise<AceiteDeTermo[]>;
}

/** Controle da transação corrente da unidade de trabalho. */
export interface RepositorioPlanos {
  listar(): Promise<Plano[]>;
  buscarPorId(id: number): Promise<Plano | null>;
  /** `padrao: true` desmarca o plano padrão anterior na mesma transação. */
  atualizar(id: number, d: DadosDoPlano, agora: Date): Promise<void>;
  buscarAssinatura(usuarioId: number): Promise<Assinatura | null>;
  /** SELECT ... FOR UPDATE: duas alterações do admin não se pisam. */
  buscarAssinaturaParaAtualizar(usuarioId: number): Promise<Assinatura | null>;
  atualizarAssinatura(
    usuarioId: number,
    d: {
      planoId: number;
      status: string;
      limitesExtra: Limites;
      fimEm: Date | null;
      planoAposFimId: number | null;
      origem: OrigemDaAssinatura;
      gratisAte: Date | null;
      motivo: string;
    },
    agora: Date,
  ): Promise<void>;
  /** Plano efetivo, status e limites já somados à cota extra (cortesia vencida volta ao plano de antes). */
  situacao(usuarioId: number, agora: Date): Promise<SituacaoDeCota>;
  /** Contagens do próprio usuário, só dele (RN-ISO-01). */
  usoDoUsuario(usuarioId: number): Promise<UsoDeCota>;
  /** Só contagens, nunca valores (D-11). */
  usoDeTodos(): Promise<Map<number, UsoDeCota>>;
  assinaturasDeTodos(): Promise<Map<number, AssinaturaComPlano>>;
}

export interface TransacaoIdentity {
  /** Primeira instrução da transação: retrato único das leituras seguintes, sem gravação. */
  tornarSomenteLeitura(): Promise<void>;
}

export interface RepositoriosIdentity {
  transacao: TransacaoIdentity;
  usuarios: RepositorioUsuarios;
  convites: RepositorioConvites;
  refreshTokens: RepositorioRefreshTokens;
  resetSenha: RepositorioResetSenha;
  tokensApi: RepositorioTokensApi;
  planos: RepositorioPlanos;
  cadastro: RepositorioCadastro;
  aceites: RepositorioAceites;
  auditoria: ConsultaAuditoria;
  painel: ConsultaPainel;
  metricas: ConsultaMetricas;
  expurgoAuditoria: ExpurgoAuditoria;
}
