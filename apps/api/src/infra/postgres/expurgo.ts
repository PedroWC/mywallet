import { ACOES_AUDITORIA } from '../../application/auditoria';
import type { Relogio } from '../../shared-kernel';
import type { Conexao } from './conexao';
import { executar } from './linhas';
import type { Pool } from './pool';

/** Retenção por tabela, em dias (documentada em `docs/operacao.md`). */
export const RETENCAO_DIAS = {
  idempotencia: 30,
  /** Contados a partir de `expira_em`: o refresh vive 30 dias, então a linha dura ~37 dias. */
  refreshToken: 7,
  resetSenha: 7,
  conviteNaoAceito: 30,
  auditoriaLoginFalha: 90,
  /** Relatos de falha do navegador (M-14): servem para triagem, não para histórico. */
  erroCliente: 30,
  /** Registro de envio de e-mail (ADR-18): só diagnóstico; sem endereço nem conteúdo. */
  envioEmail: 90,
  /** Pedido de cadastro não confirmado (T2-O6), contado a partir de `expira_em`. */
  cadastroPendente: 7,
  /** Lista de espera (T2-O6): `liberada` conta da liberação; `aguardando`, da entrada na lista. */
  listaDeEsperaLiberada: 30,
  listaDeEsperaAguardando: 180,
  /** Contador de taxa: a maior janela é de 1 dia. */
  limiteDeTaxa: 7,
  /** Fila do gateway (T2-O7), contada da conclusão; o que está aberto nunca sai. */
  eventoGateway: 90,
  tarefaGateway: 90,
  /** Avisos de cobrança já dados; `cobranca` nunca é apagada (registro contábil). */
  avisoCobranca: 365,
  /** Cópia para desfazer a exclusão (RN-LAN-18): só vale 10 minutos; sai na rotina seguinte a 1 dia. */
  lancamentoExcluido: 1,
  /** Vencimento já avisado (RN-LEM-04): só ids e data. */
  lembreteEnviado: 90,
} as const;
/** Mantido por compatibilidade com quem já importava a constante. */
export const DIAS_RETENCAO_IDEMPOTENCIA = RETENCAO_DIAS.idempotencia;
const LOTE = 1000;
const DIA_MS = 86_400_000;
const UMA_HORA_MS = 3_600_000;

type TabelaExpurgavel =
  | 'idempotencia'
  | 'refresh_token'
  | 'reset_senha_token'
  | 'convite'
  | 'auditoria'
  | 'erro_cliente'
  | 'envio_email'
  | 'cadastro_pendente'
  | 'lista_de_espera'
  | 'limite_de_taxa'
  | 'evento_gateway'
  | 'tarefa_gateway';

const antesDe = (agora: Date, dias: number): Date => new Date(agora.getTime() - dias * DIA_MS);

/**
 * Apaga em lotes (cada lote já é confirmado ao terminar, fora de transação explícita, para não segurar a
 * tabela). `tabela` e `condicao` são literais deste módulo, nunca entrada externa; os valores vão como
 * parâmetros: `$1` = limite de data, `$2` = tamanho do lote, `$3…` = `extras`.
 */
async function apagarEmLotes(
  cx: Conexao,
  tabela: TabelaExpurgavel,
  condicao: string,
  limite: Date,
  lote: number,
  extras: readonly string[] = [],
  colunaChave: 'id' | 'chave' = 'id',
): Promise<number> {
  let total = 0;
  for (;;) {
    const n = await executar(
      cx,
      `DELETE FROM ${tabela} WHERE ${colunaChave} IN (SELECT ${colunaChave} FROM ${tabela} WHERE ${condicao} LIMIT $2)`,
      [limite, lote, ...extras],
    );
    total += n;
    if (n < lote) return total;
  }
}

/**
 * Única família de consultas sem `usuario_id` do sistema: é manutenção (vale para todas as contas) e só
 * devolve a contagem, nunca dados.
 */
export function expurgarIdempotencia(cx: Conexao, agora: Date, lote = LOTE): Promise<number> {
  return apagarEmLotes(
    cx,
    'idempotencia',
    'criado_em < $1',
    antesDe(agora, RETENCAO_DIAS.idempotencia),
    lote,
  );
}

/** Refresh token expirado há mais de 7 dias (sessão ativa nunca entra). */
export function expurgarRefreshTokens(cx: Conexao, agora: Date, lote = LOTE): Promise<number> {
  return apagarEmLotes(
    cx,
    'refresh_token',
    'expira_em < $1',
    antesDe(agora, RETENCAO_DIAS.refreshToken),
    lote,
  );
}

export function expurgarResetsSenha(cx: Conexao, agora: Date, lote = LOTE): Promise<number> {
  return apagarEmLotes(
    cx,
    'reset_senha_token',
    'expira_em < $1',
    antesDe(agora, RETENCAO_DIAS.resetSenha),
    lote,
  );
}

/** Só convite nunca aceito: o aceito é histórico de quem entrou e fica. */
export function expurgarConvitesNaoAceitos(cx: Conexao, agora: Date, lote = LOTE): Promise<number> {
  return apagarEmLotes(
    cx,
    'convite',
    'usado_em IS NULL AND expira_em < $1',
    antesDe(agora, RETENCAO_DIAS.conviteNaoAceito),
    lote,
  );
}

/** Só a falha de login (ruído e dado pessoal: ip); as demais ações de auditoria não expiram. */
export function expurgarAuditoriaLoginFalha(cx: Conexao, agora: Date, lote = LOTE): Promise<number> {
  return apagarEmLotes(
    cx,
    'auditoria',
    'criado_em < $1 AND acao = $3',
    antesDe(agora, RETENCAO_DIAS.auditoriaLoginFalha),
    lote,
    [ACOES_AUDITORIA.AUTH_LOGIN_FALHA],
  );
}

/** Relato de falha do navegador com mais de 30 dias (não tem `usuario_id`; é só diagnóstico). */
export function expurgarErrosCliente(cx: Conexao, agora: Date, lote = LOTE): Promise<number> {
  return apagarEmLotes(cx, 'erro_cliente', 'criado_em < $1', antesDe(agora, RETENCAO_DIAS.erroCliente), lote);
}

/** Registro de envio de e-mail com mais de 90 dias. */
export function expurgarEnviosDeEmail(cx: Conexao, agora: Date, lote = LOTE): Promise<number> {
  return apagarEmLotes(cx, 'envio_email', 'criado_em < $1', antesDe(agora, RETENCAO_DIAS.envioEmail), lote);
}

/** Pedido de cadastro vencido há mais de 7 dias, confirmado ou não (T2-O6). */
export function expurgarCadastrosPendentes(cx: Conexao, agora: Date, lote = LOTE): Promise<number> {
  return apagarEmLotes(
    cx,
    'cadastro_pendente',
    'expira_em < $1',
    antesDe(agora, RETENCAO_DIAS.cadastroPendente),
    lote,
  );
}

/** Lista de espera: quem foi liberado sai em 30 dias; quem não foi, em 180 (decisão do autor, T2-O6). */
export async function expurgarListaDeEspera(cx: Conexao, agora: Date, lote = LOTE): Promise<number> {
  const liberadas = await apagarEmLotes(
    cx,
    'lista_de_espera',
    'liberado_em < $1',
    antesDe(agora, RETENCAO_DIAS.listaDeEsperaLiberada),
    lote,
  );
  const aguardando = await apagarEmLotes(
    cx,
    'lista_de_espera',
    'liberado_em IS NULL AND criado_em < $1',
    antesDe(agora, RETENCAO_DIAS.listaDeEsperaAguardando),
    lote,
  );
  return liberadas + aguardando;
}

/** Contador de taxa sem uso há mais de 7 dias (E2). */
export function expurgarLimiteDeTaxa(cx: Conexao, agora: Date, lote = LOTE): Promise<number> {
  return apagarEmLotes(
    cx,
    'limite_de_taxa',
    'inicio < $1',
    antesDe(agora, RETENCAO_DIAS.limiteDeTaxa),
    lote,
    [],
    'chave',
  );
}

export function expurgarEventosDoGateway(cx: Conexao, agora: Date, lote = LOTE): Promise<number> {
  return apagarEmLotes(
    cx,
    'evento_gateway',
    "status = 'PROCESSADO' AND criado_em < $1",
    antesDe(agora, RETENCAO_DIAS.eventoGateway),
    lote,
  );
}

export function expurgarTarefasDoGateway(cx: Conexao, agora: Date, lote = LOTE): Promise<number> {
  return apagarEmLotes(
    cx,
    'tarefa_gateway',
    'concluida_em < $1',
    antesDe(agora, RETENCAO_DIAS.tarefaGateway),
    lote,
  );
}

/** Sem coluna `id`: a chave é composta, e o volume é de poucas linhas por conta e mês. */
export function expurgarAvisosDeCobranca(cx: Conexao, agora: Date): Promise<number> {
  return executar(cx, 'DELETE FROM aviso_cobranca WHERE criado_em < $1', [
    antesDe(agora, RETENCAO_DIAS.avisoCobranca),
  ]);
}

/** Sem coluna `id`: a chave é composta, e só existem as exclusões do último dia. */
export function expurgarLancamentosExcluidos(cx: Conexao, agora: Date): Promise<number> {
  return executar(cx, 'DELETE FROM lancamento_excluido WHERE excluido_em < $1', [
    antesDe(agora, RETENCAO_DIAS.lancamentoExcluido),
  ]);
}

/** Sem coluna `id`: a chave é composta, e o volume é de poucas linhas por conta e mês (RN-LEM-04). */
export function expurgarLembretesEnviados(cx: Conexao, agora: Date): Promise<number> {
  return executar(cx, 'DELETE FROM lembrete_enviado WHERE criado_em < $1', [
    antesDe(agora, RETENCAO_DIAS.lembreteEnviado),
  ]);
}

const TAREFAS: ReadonlyArray<{
  tabela: TabelaExpurgavel | 'aviso_cobranca' | 'lancamento_excluido' | 'lembrete_enviado';
  rodar: (cx: Conexao, agora: Date) => Promise<number>;
}> = [
  { tabela: 'idempotencia', rodar: expurgarIdempotencia },
  { tabela: 'refresh_token', rodar: expurgarRefreshTokens },
  { tabela: 'reset_senha_token', rodar: expurgarResetsSenha },
  { tabela: 'convite', rodar: expurgarConvitesNaoAceitos },
  { tabela: 'auditoria', rodar: expurgarAuditoriaLoginFalha },
  { tabela: 'erro_cliente', rodar: expurgarErrosCliente },
  { tabela: 'envio_email', rodar: expurgarEnviosDeEmail },
  { tabela: 'cadastro_pendente', rodar: expurgarCadastrosPendentes },
  { tabela: 'lista_de_espera', rodar: expurgarListaDeEspera },
  { tabela: 'limite_de_taxa', rodar: expurgarLimiteDeTaxa },
  { tabela: 'evento_gateway', rodar: expurgarEventosDoGateway },
  { tabela: 'tarefa_gateway', rodar: expurgarTarefasDoGateway },
  { tabela: 'aviso_cobranca', rodar: expurgarAvisosDeCobranca },
  { tabela: 'lancamento_excluido', rodar: expurgarLancamentosExcluidos },
  { tabela: 'lembrete_enviado', rodar: expurgarLembretesEnviados },
];

type LogExpurgo = {
  info(o: object, m: string): void;
  warn(o: object, m: string): void;
};

/**
 * Roda as limpezas em sequência. Falha em uma tabela vira aviso (só o nome da tabela e do erro) e
 * não impede as outras.
 */
export async function expurgarTudo(
  cx: Conexao,
  agora: Date,
  logger: LogExpurgo,
): Promise<{ removidas: Record<string, number>; falhas: string[] }> {
  const removidas: Record<string, number> = {};
  const falhas: string[] = [];
  for (const { tabela, rodar } of TAREFAS) {
    try {
      removidas[tabela] = await rodar(cx, agora);
    } catch (erro) {
      falhas.push(tabela);
      logger.warn({ tabela, erro: erro instanceof Error ? erro.name : 'desconhecido' }, 'falha no expurgo');
    }
  }
  return { removidas, falhas };
}

/** Rotina diária: roda 60 s após subir e depois a cada `intervaloMs` (24 h). Nunca derruba o processo. */
export function agendarExpurgo(d: {
  pool: Pool;
  relogio: Relogio;
  logger: LogExpurgo;
  intervaloMs?: number;
  atrasoInicialMs?: number;
}): { parar(): void } {
  const rodar = async (): Promise<void> => {
    try {
      const cx = await d.pool.connect();
      try {
        const { removidas } = await expurgarTudo(cx, d.relogio.agora(), d.logger);
        d.logger.info({ removidas }, 'expurgo');
      } finally {
        cx.release();
      }
    } catch (erro) {
      d.logger.warn({ erro: erro instanceof Error ? erro.name : 'desconhecido' }, 'falha no expurgo');
    }
  };
  const inicial = setTimeout(() => void rodar(), d.atrasoInicialMs ?? 60_000);
  const periodico = setInterval(() => void rodar(), d.intervaloMs ?? 24 * UMA_HORA_MS);
  inicial.unref();
  periodico.unref();
  return {
    parar() {
      clearTimeout(inicial);
      clearInterval(periodico);
    },
  };
}
