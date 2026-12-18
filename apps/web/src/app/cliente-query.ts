import { QueryClient } from '@tanstack/react-query';
import { ErroApi } from '../lib/api';

/** Dado de consulta é tratado como fresco por 30 s: trocar de tela ou voltar o foco não refaz tudo em rede móvel. */
export const STALE_TIME_PADRAO_MS = 30_000;

/**
 * Repete uma vez, exceto em 4xx: 404, 403 ou 422 não mudam na segunda tentativa e só atrasam a mensagem.
 * Falha de rede (status 0) e 5xx repetem, que é onde o retry ajuda no celular.
 */
export function repetirConsulta(tentativas: number, erro: unknown): boolean {
  if (erro instanceof ErroApi && erro.status >= 400 && erro.status < 500) return false;
  return tentativas < 1;
}

export function criarQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { staleTime: STALE_TIME_PADRAO_MS, retry: repetirConsulta } },
  });
}
