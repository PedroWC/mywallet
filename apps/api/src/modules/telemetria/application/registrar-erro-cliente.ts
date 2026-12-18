import type { ErroClienteEntrada } from '@extrato/shared';

/** Porta de gravação; a implementação PostgreSQL fica em `infra/`. */
export interface RepositorioErroCliente {
  /** Idempotente por `id`: o reenvio do mesmo erro não duplica nem falha. */
  registrar(erro: ErroClienteEntrada, userAgent: string | null): Promise<void>;
}

/**
 * Grava um erro reportado pelo navegador (M-14). Não há regra de negócio nem `Result`: a entrada já
 * chegou validada e truncada pelo schema; se o banco falhar, a exceção sobe e a rota responde 503
 * (o cliente mantém o erro na fila e reenvia depois).
 */
export class RegistrarErroCliente {
  constructor(private readonly repositorio: RepositorioErroCliente) {}

  async rodar(erro: ErroClienteEntrada, userAgent: string | null): Promise<void> {
    await this.repositorio.registrar(erro, userAgent);
  }
}
