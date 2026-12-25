import type { StatusDaAssinaturaViva } from '../../../application/cobranca-da-conta';
import type { Centavos } from '../../../shared-kernel';
import type {
  AssinaturaGateway,
  Cobranca,
  ConfiguracaoDeCobranca,
  Cupom,
  Divergencia,
  MeioDeCobranca,
  StatusDaAssinaturaNoGateway,
  StatusDaCobranca,
} from './cobranca';
import type { Periodo } from './periodo';

export type NovaCobranca = {
  referencia: string;
  /** `null` = pagamento de conta já excluída (RN-COB-06). */
  usuarioId: number | null;
  planoId: number;
  valor: Centavos;
  meio: MeioDeCobranca;
  /** Padrão: `PENDENTE`. */
  status?: StatusDaCobranca;
  assinaturaGatewayId?: number;
  expiraEm?: Date;
  registradoPor?: number;
  observacao?: string | null;
};

export type MudancaDaCobranca = Partial<{
  status: StatusDaCobranca;
  pagoEm: Date;
  carenciaDias: number;
  toleranciaDias: number;
  inicioMinimo: Date | null;
  gatewayPagamentoId: string;
  versaoGateway: Date;
  link: string | null;
  divergencia: Divergencia;
}>;

export type FiltroDeCobrancas = {
  usuarioId?: number | undefined;
  status?: StatusDaCobranca | undefined;
  antesDe?: number | undefined;
  limite: number;
};

export type CobrancaComUsuario = Cobranca & { usuarioNome: string | null };

export interface RepositorioCobrancas {
  /** `null` = a referência já existe (outra requisição com a mesma chave). */
  criar(d: NovaCobranca, agora: Date): Promise<number | null>;
  mudar(id: number, m: MudancaDaCobranca): Promise<void>;
  gravarPeriodos(periodos: readonly Periodo[]): Promise<void>;
  porId(id: number): Promise<Cobranca | null>;
  porIdParaAtualizar(id: number): Promise<Cobranca | null>;
  porReferencia(referencia: string): Promise<Cobranca | null>;
  porPagamento(gatewayPagamentoId: string): Promise<Cobranca | null>;
  /** Em ordem de pagamento, inclusive as estornadas e contestadas. */
  jaPagasDoUsuario(usuarioId: number): Promise<Cobranca[]>;
  pixPendente(usuarioId: number): Promise<Cobranca | null>;
  expirarPixPendente(usuarioId: number, vencidoAte: Date | null): Promise<void>;
  listar(f: FiltroDeCobrancas): Promise<CobrancaComUsuario[]>;
  /** Pix iniciado há pouco e sem confirmação, para a conferência diária. */
  pixAConferir(agora: Date): Promise<Cobranca[]>;
  /** Exclusão da conta: apaga o que é da pessoa e mantém o registro contábil. */
  desvincular(usuarioId: number): Promise<void>;
}

export type NovaAssinaturaGateway = {
  referencia: string;
  usuarioId: number;
  planoId: number;
  valor: Centavos;
  expiraEm: Date;
};

export type MudancaDaAssinatura = Partial<{
  status: StatusDaAssinaturaNoGateway;
  preapprovalId: string;
  link: string | null;
  versaoGateway: Date;
  canceladaEm: Date;
}>;

export interface RepositorioAssinaturasGateway {
  criar(d: NovaAssinaturaGateway, agora: Date): Promise<number>;
  mudar(id: number, m: MudancaDaAssinatura): Promise<void>;
  porId(id: number): Promise<AssinaturaGateway | null>;
  porIdParaAtualizar(id: number): Promise<AssinaturaGateway | null>;
  porReferencia(referencia: string): Promise<AssinaturaGateway | null>;
  porPreapproval(preapprovalId: string): Promise<AssinaturaGateway | null>;
  /** PENDENTE, AUTORIZADA ou PAUSADA: no máximo uma por conta (RN-COB-07). */
  viva(usuarioId: number): Promise<(AssinaturaGateway & { status: StatusDaAssinaturaViva }) | null>;
  /** Vivas e conhecidas pelo gateway, de todas as contas, para a conferência diária. */
  aConferir(): Promise<AssinaturaGateway[]>;
}

export interface RepositorioConfiguracaoDeCobranca {
  ler(): Promise<ConfiguracaoDeCobranca>;
  /** SELECT ... FOR UPDATE. */
  travar(): Promise<ConfiguracaoDeCobranca>;
  gravar(
    d: Omit<ConfiguracaoDeCobranca, 'atualizadoEm'> & { atualizadoPor: number | null },
    agora: Date,
  ): Promise<void>;
}

export interface RepositorioCupons {
  listar(): Promise<Cupom[]>;
  /** `null` = código repetido. */
  criar(d: Pick<Cupom, 'codigo' | 'dias' | 'validoAte' | 'maxUsos'>, agora: Date): Promise<Cupom | null>;
  alterarAtivo(id: number, ativo: boolean): Promise<Cupom | null>;
  /** Trava a linha até o fim da transação: a contagem de usos não passa de `maxUsos`. */
  travarPorCodigo(codigo: string): Promise<Cupom | null>;
  /** `false` = a conta já usou um cupom. */
  usar(cupomId: number, usuarioId: number, agora: Date): Promise<boolean>;
}

export type EventoRecebido = {
  id: number;
  tipo: string;
  recursoId: string;
  avisos: number;
  tentativas: number;
};
export type TipoDeTarefa = 'CANCELAR_ASSINATURA' | 'REEMBOLSAR';
export type TarefaDoGateway = {
  id: number;
  tipo: TipoDeTarefa;
  alvo: string;
  chave: string;
  tentativas: number;
};

export interface RepositorioFilaDoGateway {
  receber(d: { tipo: string; recursoId: string; requisicaoId: string }, agora: Date): Promise<void>;
  /** Reserva um evento por alguns minutos (outra instância não o pega) e conta a tentativa. */
  reservarEvento(agora: Date): Promise<EventoRecebido | null>;
  /** Se chegou aviso novo durante o processamento, o evento volta para a fila. `erro` = alerta no painel. */
  concluirEvento(e: EventoRecebido, erro: string | null, agora: Date): Promise<void>;
  adiarEvento(e: EventoRecebido, erro: string, agora: Date): Promise<void>;

  /** Repetir o mesmo pedido não cria outra tarefa. */
  enfileirar(tipo: TipoDeTarefa, alvo: string, agora: Date): Promise<void>;
  temTarefa(tipo: TipoDeTarefa, alvo: string): Promise<boolean>;
  reservarTarefa(agora: Date): Promise<TarefaDoGateway | null>;
  concluirTarefa(id: number, agora: Date): Promise<void>;
  adiarTarefa(t: TarefaDoGateway, erro: string, agora: Date): Promise<void>;
}

export type AvisoAEnviar = { usuarioId: number; tipo: string; referenteA: string };

export interface RepositorioAvisosDeCobranca {
  /** Cada aviso existe uma vez por conta, tipo e data (RN-COB-10). */
  registrar(a: AvisoAEnviar, agora: Date): Promise<void>;
  /** Marca como enviados e devolve os que estavam na fila; duas instâncias nunca recebem o mesmo. */
  retirar(limite: number, agora: Date): Promise<AvisoAEnviar[]>;
}

export interface RepositoriosBilling {
  cobrancas: RepositorioCobrancas;
  assinaturas: RepositorioAssinaturasGateway;
  configuracao: RepositorioConfiguracaoDeCobranca;
  cupons: RepositorioCupons;
  fila: RepositorioFilaDoGateway;
  avisos: RepositorioAvisosDeCobranca;
}
