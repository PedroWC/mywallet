import type { PoolClient } from 'pg';

export type Conexao = PoolClient;

/**
 * Confere que a URL é de PostgreSQL e a devolve intacta (o `pg` lê usuário, senha, host e banco dela).
 * A mensagem de erro não cita a URL: ela carrega a senha e pode ir ao log (RNF-09).
 */
export function validarDatabaseUrl(url: string): string {
  if (!/^postgres(?:ql)?:\/\/[^/]+\/[^/?]+/.test(url)) {
    throw new Error('DATABASE_URL inválida: esperado postgres://usuario:senha@host:porta/banco');
  }
  return url;
}
