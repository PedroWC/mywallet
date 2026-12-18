import { AsyncLocalStorage } from 'node:async_hooks';

/** O que a observação precisa do logger: só `info`/`warn` com objeto estruturado. */
export interface LogObservacao {
  info(o: object, m: string): void;
  warn(o: object, m: string): void;
}

/**
 * Contexto de observação da requisição corrente (O-02, O-03). Viaja por `AsyncLocalStorage` para o medidor
 * de consulta (no pool) e o registro de caso de uso (`BaseUseCase`) enxergarem o nome do caso de uso e o
 * logger da requisição (`request_id` e `usuario_id`) sem mudar assinatura de classe nenhuma.
 */
export interface Observacao {
  /** Função: o middleware de autenticação troca o logger depois de a observação abrir (O-01). */
  readonly logger: () => LogObservacao | undefined;
  /** Nome da classe do caso de uso em execução; ausente fora de caso de uso. */
  readonly casoDeUso?: string;
}

const armazenamento = new AsyncLocalStorage<Observacao>();

export const SEM_CASO_DE_USO = 'fora-de-caso-de-uso';

export function executarComObservacao<T>(obs: Observacao, fn: () => T): T {
  return armazenamento.run(obs, fn);
}

/** `undefined` em CLI, teste ou qualquer execução fora de uma requisição. */
export function observacaoAtual(): Observacao | undefined {
  return armazenamento.getStore();
}
