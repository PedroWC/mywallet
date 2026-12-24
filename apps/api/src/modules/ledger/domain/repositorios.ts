import type { Centavos, Competencia, DataCivil, Result } from '../../../shared-kernel';
import type { AbastecimentoVisao, Combustivel, DadosAbastecimento, PontoDoOdometro } from './abastecimento';
import type { ParteDivisao, ParteDivisaoVisao } from './divisao';
import type { PontoDeAbastecimento } from './estatisticas-veiculo';
import type { EtiquetaResumo, EtiquetaVisao } from './etiqueta';
import type { FiltroLancamentos } from './filtro';
import type {
  DadosLancamento,
  Lancamento,
  LancamentoVisao,
  OrigemLancamento,
  TipoLancamento,
} from './lancamento';
import type { DadosParcelamento, Parcelamento, ParcelamentoVisao } from './parcelamento';
import type { DadosRecorrencia, Recorrencia, RecorrenciaVisao } from './recorrencia';
import type { LancamentoCandidato, UltimoLancamentoDeFixo } from './sugestoes-fixo';

/** Ids `null` quando o item está inativo. */
export interface SugestaoEstabelecimento {
  estabelecimento: string;
  tipo: TipoLancamento;
  meioPagamentoId: number | null;
  responsavelId: number | null;
  categoriaId: number | null;
}

/** Construído com `(cx, usuarioId)`; filtra por `usuarioId` (RN-ISO-01). */
export interface RepositorioLancamentos {
  /** `origem` identifica quem criou (app ou agente); o padrão é o app. */
  inserir(d: DadosLancamento, origem?: OrigemLancamento): Promise<number>;
  buscar(id: number): Promise<LancamentoVisao | null>;
  /** `SELECT ... FOR UPDATE`. */
  buscarParaAtualizar(id: number): Promise<Lancamento | null>;
  /** Falha com `FIXO_JA_GERADO_NA_COMPETENCIA` se o fixo já tem lançamento na nova competência. */
  atualizar(id: number, d: DadosLancamento): Promise<Result<void>>;
  excluir(id: number): Promise<void>;
  /** Até 3, mais recentes. */
  buscarDuplicados(c: {
    data: DataCivil;
    valor: Centavos;
    estabelecimentoNormalizado: string;
    excetoId?: number;
  }): Promise<LancamentoVisao[]>;
  listar(
    f: FiltroLancamentos,
    p: { pagina: number; tamanho: number },
  ): Promise<{ itens: LancamentoVisao[]; total: number; saidas: Centavos; entradas: Centavos }>;
  sugerir(prefixoNormalizado: string, limite: number): Promise<SugestaoEstabelecimento[]>;
  ultimoMeioAtivoUsado(): Promise<number | null>;
  /** `null` quando `ux_lanc_recorrencia_comp` já tem a recorrência na competência. */
  inserirSeAusente(d: DadosLancamento): Promise<number | null>;
  atualizarCategoria(id: number, categoriaId: number): Promise<void>;
  /** Ids do usuário encontrados, travados com `FOR UPDATE` (RF-LAN-11). */
  travarVarios(ids: number[]): Promise<number[]>;
  /** Um `UPDATE` do usuário; devolve as linhas atualizadas (RF-LAN-11). */
  atualizarEmLote(ids: number[], c: { categoriaId?: number; responsavelId?: number }): Promise<number>;
  /** Valor diferente do gravado zera `conferido`/`conferido_em` (RN-LAN-08). */
  atualizarParcela(
    id: number,
    d: { valor: Centavos; responsavelId: number; categoriaId: number | null },
  ): Promise<void>;
  excluirVarios(ids: number[]): Promise<void>;
  /** RN-LAN-12: dos ids dados, os que são receita ou aporte (não aceitam categoria). */
  idsSemCategoriaPorTipo(ids: number[]): Promise<number[]>;
  /** Todos da competência, por `data_lancamento, id` (RF-REL-02). */
  listarDaCompetencia(c: Competencia): Promise<LancamentoVisao[]>;
  /** Ordenadas por `parcela_numero`. */
  daParcelamento(parcelamentoId: number): Promise<LancamentoVisao[]>;
}

export interface VeiculoParaAbastecimento {
  id: number;
  nome: string;
  ativo: boolean;
  combustivelPadrao: Combustivel;
}

/** Construído com `(cx, usuarioId)`; todo SQL filtra `usuario_id` (RN-ISO-01). */
export interface RepositorioAbastecimentos {
  /** `FOR UPDATE` no veículo: serializa gravações do mesmo carro, para a checagem de odômetro valer. */
  travarVeiculo(id: number): Promise<VeiculoParaAbastecimento | null>;
  /** `anterior`: último com (data, km) <= ao dado; `proximo`: primeiro com (data, km) maior. */
  vizinhos(
    veiculoId: number,
    ponto: PontoDoOdometro,
    excetoLancamentoId: number | null,
  ): Promise<{ anterior: PontoDoOdometro | null; proximo: PontoDoOdometro | null }>;
  /** Insere ou substitui o abastecimento do lançamento. */
  gravar(lancamentoId: number, d: DadosAbastecimento): Promise<void>;
  remover(lancamentoId: number): Promise<void>;
  dosLancamentos(ids: number[]): Promise<Map<number, AbastecimentoVisao>>;
  /** Veículo do usuário, sem travar; `null` para inexistente ou de outro usuário. */
  veiculo(id: number): Promise<{ id: number; nome: string } | null>;
  /** Todos os abastecimentos do veículo (o "anterior" de um depende do histórico inteiro). */
  doVeiculo(veiculoId: number): Promise<PontoDeAbastecimento[]>;
}

export interface RepositorioRecorrencias {
  /** Ativas, pausadas e encerradas; depois por descrição. */
  listar(): Promise<RecorrenciaVisao[]>;
  buscar(id: number): Promise<RecorrenciaVisao | null>;
  buscarParaAtualizar(id: number): Promise<Recorrencia | null>;
  criar(d: DadosRecorrencia): Promise<number>;
  atualizar(id: number, d: DadosRecorrencia): Promise<void>;
  definirAtiva(id: number, ativa: boolean): Promise<void>;
  encerrar(id: number, fim: Competencia): Promise<void>;
  /** Violação de chave estrangeira vira `recorrenciaComLancamentos`. */
  excluir(id: number): Promise<Result<void>>;
  aplicaveis(c: Competencia): Promise<Recorrencia[]>;
  /** Ids de recorrências que já têm lançamento na competência. */
  geradas(c: Competencia): Promise<Set<number>>;
  /** Valor do lançamento mais recente de cada recorrência variável com competência anterior a `c`. */
  valoresAnteriores(c: Competencia): Promise<Map<number, Centavos>>;
  /** #5: despesas avulsas (sem fixo nem parcelamento) desde a competência `desde`, para achar repetições. */
  candidatosASugestao(desde: Competencia): Promise<LancamentoCandidato[]>;
  /** #5: os dois lançamentos mais recentes de cada recorrência ativa. */
  ultimosDeFixosAtivos(): Promise<UltimoLancamentoDeFixo[]>;
}

export interface RepositorioParcelamentos {
  criar(d: DadosParcelamento): Promise<number>;
  buscar(id: number, competenciaAtual: Competencia): Promise<ParcelamentoVisao | null>;
  buscarParaAtualizar(id: number): Promise<Parcelamento | null>;
  listar(competenciaAtual: Competencia): Promise<ParcelamentoVisao[]>;
  atualizar(
    id: number,
    d: { valorParcela: Centavos; responsavelId: number; categoriaId: number | null },
  ): Promise<void>;
  marcarCancelado(id: number): Promise<void>;
  aVencer(
    competenciaAtual: Competencia,
  ): Promise<{ competencia: Competencia; quantidade: number; total: Centavos }[]>;
}

/** Construído com `(cx, usuarioId)`; todo SQL filtra `usuario_id` (RN-ISO-01). */
export interface RepositorioDivisoes {
  /** Partes de cada lançamento dividido (os não divididos ficam fora do mapa), na ordem do cadastro. */
  dosLancamentos(ids: number[]): Promise<Map<number, ParteDivisaoVisao[]>>;
  /** Troca a divisão do lançamento pelas partes dadas (vazio = desfaz). */
  substituir(lancamentoId: number, partes: readonly ParteDivisao[]): Promise<void>;
  removerVarios(lancamentoIds: number[]): Promise<void>;
}

/** Construído com `(cx, usuarioId)`; todo SQL filtra `usuario_id` (RN-ISO-01). */
export interface RepositorioEtiquetas {
  listar(): Promise<EtiquetaResumo[]>;
  contar(): Promise<number>;
  buscar(id: number): Promise<EtiquetaVisao | null>;
  /** `contar` e `nomeEmUso` travam a linha do usuário: criações e renomeações concorrentes se serializam. */
  criar(nome: string, normalizado: string): Promise<EtiquetaVisao>;
  /** `null` se a etiqueta não é do usuário. */
  renomear(id: number, nome: string, normalizado: string): Promise<EtiquetaVisao | null>;
  nomeEmUso(normalizado: string, exceto?: number): Promise<boolean>;
  excluir(id: number): Promise<boolean>;
  /** Dos ids pedidos, os que são do usuário. */
  existentes(ids: number[]): Promise<number[]>;
  dosLancamentos(lancamentoIds: number[]): Promise<Map<number, EtiquetaVisao[]>>;
  /** Troca as etiquetas do lançamento pelas dadas (vazio = limpa). */
  substituir(lancamentoId: number, etiquetaIds: readonly number[]): Promise<void>;
  /** Acrescenta a etiqueta aos lançamentos (já etiquetados ficam como estão) e devolve quantos ganharam. */
  adicionarEmLote(lancamentoIds: number[], etiquetaId: number): Promise<number>;
  removerEmLote(lancamentoIds: number[], etiquetaId: number): Promise<number>;
  /** Quantas etiquetas cada lançamento teria após acrescentar mais uma (limite de 10, RN-ETQ-02). */
  lancamentosNoLimite(lancamentoIds: number[], etiquetaId: number): Promise<number[]>;
}

export interface RepositorioIdempotencia {
  reservar(
    chave: string,
    hash: string,
  ): Promise<{ reservada: true } | { reservada: false; hash: string; lancamentoId: number | null }>;
  vincular(chave: string, lancamentoId: number): Promise<void>;
}

/** Construído com `(cx, usuarioId)`; todo SQL filtra `usuario_id` (RN-ISO-01). RN-LAN-13 a RN-LAN-18. */
export interface LixeiraDeLancamentos {
  /** Copia o lançamento e os filhos; substitui a cópia anterior do mesmo id. */
  guardar(lancamentoId: number, agora: Date): Promise<void>;
  /** Trava a cópia (`FOR UPDATE`); `null` se não há. */
  excluidoEm(lancamentoId: number): Promise<Date | null>;
  /**
   * Reinsere com o mesmo id, não conferido, e apaga a cópia. Falha com `RESTAURACAO_INDISPONIVEL`, sem gravar
   * nada, se algo de que o lançamento depende sumiu ou se o lugar dele foi ocupado.
   */
  restaurar(lancamentoId: number): Promise<Result<void>>;
}

export interface RepositoriosLedger {
  lancamentos: RepositorioLancamentos;
  idempotencia: RepositorioIdempotencia;
  recorrencias: RepositorioRecorrencias;
  parcelamentos: RepositorioParcelamentos;
  abastecimentos: RepositorioAbastecimentos;
  divisoes: RepositorioDivisoes;
  etiquetas: RepositorioEtiquetas;
  lixeira: LixeiraDeLancamentos;
}
