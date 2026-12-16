import type { Connection } from 'oracledb';

export type Conexao = Connection;

/**
 * `oracle://usuario:senha@host:porta/servico` — Easy Connect em texto puro (Oracle em contêiner, rede privada).
 * `oracles://usuario:senha@host[:porta]/servico` — TLS (`tcps`) com validação do DN do servidor, para o
 * Autonomous Database sem wallet (mTLS desligado no console). Porta padrão 1522.
 * O modo Thin ignora parâmetros TLS no Easy Connect, por isso o `oracles` monta o descriptor completo.
 */
export function parseDatabaseUrl(url: string): {
  user: string;
  password: string;
  connectString: string;
} {
  const m = /^(oracles?):\/\/([^:@/]+):([^@/]*)@([^/:]+)(?::(\d+))?\/(.+)$/.exec(url);
  if (!m) {
    throw new Error(
      'DATABASE_URL inválida: esperado oracle://usuario:senha@host:porta/servico (ou oracles:// para TLS)',
    );
  }
  const [, esquema, user, password, host, porta, servico] = m as unknown as [
    string,
    string,
    string,
    string,
    string,
    string | undefined,
    string,
  ];
  const credenciais = { user: decodeURIComponent(user), password: decodeURIComponent(password) };
  if (esquema === 'oracles') {
    const p = porta ?? '1522';
    return {
      ...credenciais,
      connectString: `(description=(retry_count=3)(retry_delay=2)(address=(protocol=tcps)(port=${p})(host=${host}))(connect_data=(service_name=${servico}))(security=(ssl_server_dn_match=yes)))`,
    };
  }
  return { ...credenciais, connectString: `${host}${porta ? `:${porta}` : ''}/${servico}` };
}
