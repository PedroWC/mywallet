import type { Pool as PgPool, PoolClient } from 'pg';
import { observacaoAtual, SEM_CASO_DE_USO } from '../../application/contexto-observacao';

const TAMANHO_DA_CONSULTA = 80;

export type LogMedidor = { warn(o: object, m: string): void };

export type OpcoesDoMedidor = {
  /** Limiar em ms; 0 (ou menos) desliga a medição. */
  limiteMs: number;
  logger?: LogMedidor | undefined;
  /** Injetável nos testes (relógio que lança, etc.). */
  agora?: () => number;
};

/**
 * Primeiros 80 caracteres do SQL, espaços colapsados. Todo SQL do sistema usa bind variables, então o texto
 * não carrega valor; o corte ainda limita o estrago se alguém interpolar um literal por engano (RNF-09).
 */
export function resumirSql(texto: string): string {
  return texto.replace(/\s+/g, ' ').trim().slice(0, TAMANHO_DA_CONSULTA);
}

function textoDe(arg: unknown): string {
  if (typeof arg === 'string') return arg;
  if (typeof arg === 'object' && arg !== null && 'text' in arg && typeof arg.text === 'string')
    return arg.text;
  return '';
}

/**
 * Decora `cx.query` para registrar (`warn`) toda consulta acima do limiar, com o nome do caso de uso, a
 * duração e o início do SQL; **nunca** os parâmetros nem as linhas (D-23). Medir não altera resultado nem
 * erro: falha do medidor é engolida (um aviso por processo) e a consulta que lança é relançada intacta.
 */
export function medirConsultas(pool: PgPool, opcoes: OpcoesDoMedidor): void {
  if (opcoes.limiteMs <= 0) return;
  const agora = opcoes.agora ?? (() => performance.now());
  let avisouFalha = false;

  const registrar = (consulta: string, inicio: number, linhas: number | null | undefined): void => {
    try {
      const duracao = agora() - inicio;
      if (duracao < opcoes.limiteMs) return;
      const obs = observacaoAtual();
      const logger = obs?.logger() ?? opcoes.logger;
      logger?.warn(
        {
          caso_de_uso: obs?.casoDeUso ?? SEM_CASO_DE_USO,
          duracao_ms: Math.round(duracao),
          consulta: resumirSql(consulta),
          ...(typeof linhas === 'number' ? { linhas } : {}),
        },
        'consulta lenta',
      );
    } catch {
      if (!avisouFalha) {
        avisouFalha = true;
        try {
          opcoes.logger?.warn({}, 'medidor de consulta falhou; medição segue sem registrar');
        } catch {
          // sem saída: o medidor nunca pode derrubar a consulta
        }
      }
    }
  };

  pool.on('connect', (cx: PoolClient) => {
    const original = cx.query.bind(cx) as (...args: unknown[]) => unknown;
    (cx as unknown as { query: (...args: unknown[]) => unknown }).query = (...args: unknown[]): unknown => {
      let inicio = 0;
      try {
        inicio = agora();
      } catch {
        return original(...args);
      }
      const consulta = textoDe(args[0]);
      const ultimo = args[args.length - 1];
      if (typeof ultimo === 'function') {
        // Estilo callback (é o que `pool.query` usa por dentro).
        const cb = ultimo as (erro: unknown, res?: { rowCount?: number | null }) => void;
        const embrulhado = (erro: unknown, res?: { rowCount?: number | null }): void => {
          registrar(consulta, inicio, res?.rowCount);
          cb(erro, res);
        };
        return original(...args.slice(0, -1), embrulhado);
      }
      const retorno = original(...args);
      if (
        retorno !== null &&
        typeof retorno === 'object' &&
        'then' in retorno &&
        typeof retorno.then === 'function'
      ) {
        (retorno as Promise<{ rowCount?: number | null }>).then(
          (res) => registrar(consulta, inicio, res.rowCount),
          () => registrar(consulta, inicio, undefined),
        );
      }
      return retorno;
    };
  });
}
