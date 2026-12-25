import type { LancamentoDto } from '../ledger/dtos';

export type Papel = 'ADMIN' | 'SUPORTE' | 'FINANCEIRO' | 'USER';
export type StatusUsuario = 'ATIVO' | 'BLOQUEADO';
export type StatusConvite = 'PENDENTE' | 'ACEITO' | 'EXPIRADO' | 'REVOGADO';

export interface UsuarioSessaoDto {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  /** T2-O6: falta aceitar a versão vigente dos termos; a interface bloqueia o uso até aceitar (RN-TER-02). */
  aceiteNecessario: boolean;
}

export interface SessaoDto {
  accessToken: string;
  expiraEm: string;
  usuario: UsuarioSessaoDto;
}

export interface ConviteDto {
  id: string;
  email: string;
  papel: Papel;
  status: StatusConvite;
  expiraEm: string;
  criadoEm: string;
}

export interface ConviteCriadoDto {
  convite: ConviteDto;
  link: string;
  emailEnviado: boolean;
}

export interface ConvitePublicoDto {
  email: string;
  papel: Papel;
}

export interface UsuarioAdminDto {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  status: StatusUsuario;
  ultimoAcessoEm: string | null;
  /** E1: o e-mail da conta foi provado (convite ou confirmação). */
  emailVerificado: boolean;
  /** Só na listagem de usuários (RN-USR-13). */
  limitesToken?: LimitesTokenDto;
  /** Só na listagem de usuários (D-11). */
  assinatura?: AssinaturaAdminDto;
}

export interface LimitesTokenDto {
  /** O que vale hoje: ajuste individual, ou o padrão do papel quando não há ajuste. */
  efetivo: { porMinuto: number; porDia: number };
  /** O ajuste gravado pelo admin; `null` = usa o padrão do papel. */
  ajuste: { porMinuto: number | null; porDia: number | null };
}

export interface LinkRedefinicaoDto {
  /** Só para ADMIN (RN-PAP-03). */
  link?: string;
  expiraEm: string;
  emailEnviado: boolean;
}

export interface EventoAuditoriaDto {
  id: string;
  criadoEm: string;
  acao: string;
  ator: { id: string; nome: string } | null;
  alvo: { id: string; nome: string } | null;
  ip: string | null;
  detalhe: Record<string, unknown> | null;
}

/** Painel operacional do administrador (9c): só agregados, sem dado financeiro nem de pessoa (D-04). */
export interface PainelAdminDto {
  geradoEm: string;
  usuarios: { ativos: number; bloqueados: number; administradores: number };
  convites: { pendentes: number; expirados: number };
  importacoes: { dia: string; concluidas: number; falhas: number }[];
  erros: { dia: string; total: number }[];
  grupos: { mensagem: string; origem: string; rota: string | null; total: number; ultimoEm: string }[];
  atencao: {
    codigo:
      | 'ERROS_24H'
      | 'IMPORTACOES_FALHAS_7D'
      | 'USUARIOS_BLOQUEADOS'
      | 'CONVITES_EXPIRADOS'
      | 'EMAIL_FALHAS_24H'
      | 'EMAIL_NAO_CONFIGURADO'
      | 'BACKUP_EXTERNO_ATRASADO'
      | 'PAGAMENTO_FALHANDO';
    quantidade: number;
  }[];
  /** E1: SMTP configurado e envios que falharam de vez nas últimas 24 horas. */
  email: { configurado: boolean; falhas24h: number };
}

export interface ProporcaoDto {
  total: number;
  /** Zero = não há percentual: a tela mostra "—", nunca 0% (RN-MET-02). */
  de: number;
  /** Quem ainda está no prazo de 7 dias, fora de `total` e de `de`. */
  emObservacao: number;
}

/** T2-O8 (D3): números do serviço, sem nome, e-mail, id nem finanças de pessoa (RN-MET). */
export interface MetricasDto {
  geradoEm: string;
  pagantesHoje: number;
  receitaRecorrenteCentavos: number;
  /** Do mais antigo ao atual. */
  meses: {
    /** `AAAA-MM`. */
    mes: string;
    parcial: boolean;
    cadastros: number;
    ativacao: ProporcaoDto;
    conversaoDoTeste: ProporcaoDto;
    cancelamentos: number;
    recebidoCentavos: number;
  }[];
}

export interface ListaDto<T> {
  itens: T[];
}

export interface PaginaDto<T> {
  itens: T[];
  pagina: number;
  tamanho: number;
  total: number;
}

export interface ProblemaDto {
  type: string;
  title: string;
  status: number;
  code: string;
  detail: string;
  request_id: string;
  erros?: { campo: string; mensagem: string }[];
  segundosRestantes?: number;
  duplicados?: LancamentoDto[];
  /** Em `FATURA_JA_IMPORTADA`: a fatura que já contém este PDF. */
  faturaId?: number;
  /** Em `FATURA_COM_PENDENCIAS`: o que ainda impede o fechamento. */
  pendencias?: { status: string; quantidade: number }[];
  /** Em `ABERTURA_BLOQUEADA`: as pré-condições que faltam (D-12). Em `VENDA_INDISPONIVEL`, as da D-13. */
  faltas?: string[];
  /** Em `CONTRATACAO_RECUSADA` e `DESISTENCIA_FORA_DO_PRAZO`. */
  motivo?: string;
  /** Em `FUNCIONALIDADE_NAO_INCLUIDA`. */
  funcionalidade?: FuncionalidadeDto;
}

export interface RespostaGenericaDto {
  mensagem: string;
}

export interface SessaoAtivaDto {
  id: string;
  criadaEm: string;
  ultimoUsoEm: string;
  userAgent: string | null;
  atual: boolean;
}

export type SecaoExportacao =
  | 'preferencias'
  | 'meiosPagamento'
  | 'responsaveis'
  | 'categorias'
  | 'veiculos'
  | 'abastecimentos'
  | 'lancamentos'
  | 'lancamentosExcluidos'
  | 'divisoes'
  | 'etiquetas'
  | 'vinculosEtiqueta'
  | 'recorrencias'
  | 'parcelamentos'
  | 'faturas'
  | 'acertos'
  | 'metasReserva'
  | 'tetosCategoria'
  | 'importacoes'
  | 'tokensApi'
  | 'assinatura'
  | 'cobrancas'
  | 'aceitesTermos';

export interface ExportacaoDadosDto {
  formato: 'extrato-meus-dados';
  versao: 1;
  geradoEm: string;
  valoresEm: 'centavos';
  conta: { nome: string; email: string; papel: Papel; criadoEm: string };
  dados: Record<SecaoExportacao, unknown[]>;
}

export type StatusTokenApiDto = 'ATIVO' | 'REVOGADO' | 'EXPIRADO';

export interface TokenApiDto {
  id: number;
  nome: string;
  /** Início do token, só para reconhecê-lo na lista; não basta para usá-lo. */
  prefixo: string;
  escopos: string[];
  status: StatusTokenApiDto;
  expiraEm: string;
  ultimoUsoEm: string | null;
  revogadoEm: string | null;
  criadoEm: string;
}

/** Resposta da criação: o `token` aparece só aqui, uma única vez. */
export interface TokenApiCriadoDto extends TokenApiDto {
  token: string;
}

/** Chaves estáveis dos limites de um plano (ADR-18); ausente = sem limite. */
export type RecursoLimitadoDto =
  | 'lancamentosPorMes'
  | 'faturasPorMes'
  | 'mesesDeHistorico'
  | 'meiosPagamento'
  | 'responsaveis'
  | 'veiculos'
  | 'recorrencias'
  | 'etiquetas'
  | 'tokensApi';

export type LimitesDto = Partial<Record<RecursoLimitadoDto, number>>;

/** Uso medido por contagem; `mesesDeHistorico` não tem contagem. */
export type UsoDto = Partial<Record<Exclude<RecursoLimitadoDto, 'mesesDeHistorico'>, number>>;

export type StatusAssinaturaDto = 'TESTE' | 'ATIVA' | 'SOMENTE_LEITURA' | 'CANCELADA';

/** B3: chave ausente = liberada; só `false` bloqueia. */
export type FuncionalidadeDto = 'importacaoPdf' | 'relatorioAnual' | 'tokenApi' | 'modo503020';
export type FuncionalidadesDto = Partial<Record<FuncionalidadeDto, boolean>>;

/** T2-O7: de onde vem o prazo do plano e até quando ele vale. Vencido, `origem` volta a `PADRAO`. */
export interface PrazoDoPlanoDto {
  origem: 'PADRAO' | 'CORTESIA' | 'TESTE' | 'PAGA';
  /** Só na cortesia: quando a conta volta ao plano de antes. */
  cortesiaAte: string | null;
  testeAte: string | null;
  /** Fim do período pago; na carência, já passou. */
  pagoAte: string | null;
  emCarencia: boolean;
  renovacaoCancelada: boolean;
}

/** `GET /eu/plano`: o plano, o status, os limites que valem hoje e o uso do próprio usuário. */
export interface MeuPlanoDto extends PrazoDoPlanoDto {
  plano: { codigo: string; nome: string };
  status: StatusAssinaturaDto;
  limites: LimitesDto;
  funcionalidades: FuncionalidadesDto;
  /** Há assinatura no cartão que renova sozinha. */
  renovaSozinho: boolean;
  podeCancelarRenovacao: boolean;
  /** O Mercado Pago parou de cobrar o cartão; cancelar libera contratar de novo. */
  renovacaoPausada: boolean;
  /** Plano pago que a própria pessoa renova, mesmo com a venda desligada; `null` = nada a renovar. */
  renovacao: { planoId: string; precoMensalCentavos: number } | null;
  uso: UsoDto;
}

export interface PlanoDto {
  id: string;
  codigo: string;
  nome: string;
  ativo: boolean;
  padrao: boolean;
  limites: LimitesDto;
  funcionalidades: FuncionalidadesDto;
  /** `null` = não é vendido. */
  precoMensalCentavos: number | null;
  atualizadoEm: string;
}

/**
 * Plano, status e contagens de uso de cada usuário, vistos pelo admin (D-11). Contagens, nunca
 * valores, descrições nem categorias.
 */
export interface AssinaturaAdminDto extends PrazoDoPlanoDto {
  /** O plano efetivo: vencido o prazo, é o de volta. */
  plano: { id: string; codigo: string; nome: string };
  status: StatusAssinaturaDto;
  limitesExtra: LimitesDto;
  uso: UsoDto;
}

export type ModoCadastroDto = 'FECHADO' | 'LISTA_DE_ESPERA' | 'ABERTO';
export type PreCondicaoDeAberturaDto = 'HCAPTCHA' | 'TERMOS' | 'SMTP' | 'PLANO_PADRAO';

/** `GET /cadastro/estado` (pública): o que a tela mostra. `modo` é o efetivo. */
export interface EstadoCadastroDto {
  modo: ModoCadastroDto;
  chaveCaptcha: string | null;
  versoes: { termos: string; privacidade: string } | null;
}

export interface TextoLegalDto {
  versao: string;
  texto: string;
}

export interface ConfiguracaoCadastroDto {
  modo: ModoCadastroDto;
  /** O que vale agora: teto atingido ou pré-condição perdida rebaixam o modo configurado (RN-ABE-05). */
  modoEfetivo: ModoCadastroDto;
  limiteUsuarios: number | null;
  contas: number;
  aguardando: number;
  faltas: { listaDeEspera: PreCondicaoDeAberturaDto[]; aberto: PreCondicaoDeAberturaDto[] };
  atualizadoEm: string;
}

export interface EntradaListaDeEsperaDto {
  id: string;
  email: string;
  criadoEm: string;
}

export interface LiberacaoListaDeEsperaDto {
  convites: { email: string; link: string; expiraEm: string }[];
  semConvite: number;
}

export interface CadastroPendenteDto {
  email: string;
}
