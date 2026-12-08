import type { Connection } from 'oracledb';

export type Conexao = Connection;

export function parseDatabaseUrl(url: string): {
  user: string;
  password: string;
  connectString: string;
} {
  const m = /^oracle:\/\/([^:@/]+):([^@/]*)@([^/]+)\/(.+)$/.exec(url);
  if (!m) throw new Error('DATABASE_URL inválida: esperado oracle://usuario:senha@host:porta/servico');
  const [, user, password, host, servico] = m as unknown as [string, string, string, string, string];
  return {
    user: decodeURIComponent(user),
    password: decodeURIComponent(password),
    connectString: `${host}/${servico}`,
  };
}
