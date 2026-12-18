import type { Pool } from '../../../infra/postgres/pool';
import type { TokenApi } from '../domain/token-api';
import { TokenApiRepositorioPostgres } from './token-api-repositorio-postgres';

/**
 * Leituras do middleware `autenticarToken`, fora de transação e em conexão própria (como
 * `consultarAcesso`): a credencial é conferida antes de existir contexto de usuário.
 */
export function criarAcessoTokenApi(pool: Pool) {
  async function comRepositorio<T>(fn: (r: TokenApiRepositorioPostgres) => Promise<T>): Promise<T> {
    const cx = await pool.connect();
    try {
      return await fn(new TokenApiRepositorioPostgres(cx));
    } finally {
      cx.release();
    }
  }
  return {
    buscarPorHash: (hash: string): Promise<TokenApi | null> => comRepositorio((r) => r.buscarPorHash(hash)),
    registrarUso: (id: number, agora: Date): Promise<void> =>
      comRepositorio((r) => r.registrarUso(id, agora)),
  };
}
