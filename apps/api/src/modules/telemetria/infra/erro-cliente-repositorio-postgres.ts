import type { ErroClienteEntrada } from '@extrato/shared';
import type { Pool } from '../../../infra/postgres/pool';
import type { RepositorioErroCliente } from '../application/registrar-erro-cliente';

const LIMITE_USER_AGENT = 300;

export class ErroClienteRepositorioPostgres implements RepositorioErroCliente {
  /** Um único INSERT: não precisa de Unit of Work. */
  constructor(private readonly pool: Pick<Pool, 'query'>) {}

  async registrar(erro: ErroClienteEntrada, userAgent: string | null): Promise<void> {
    await this.pool.query(
      `INSERT INTO erro_cliente (id, mensagem, pilha, origem, rota, request_id, status_http, versao_app,
         user_agent, ocorrido_em)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10::timestamptz, now()))
       ON CONFLICT (id) DO NOTHING`,
      [
        erro.id,
        erro.mensagem,
        erro.pilha ?? null,
        erro.origem,
        erro.rota ?? null,
        erro.requestId ?? null,
        erro.statusHttp ?? null,
        erro.versaoApp ?? null,
        // Texto do cabeçalho vindo do cliente: sem byte nulo (o PostgreSQL recusa) e no teto da coluna.
        userAgent === null ? null : userAgent.replaceAll('\u0000', '').slice(0, LIMITE_USER_AGENT),
        erro.ocorridoEm ?? null,
      ],
    );
  }
}
