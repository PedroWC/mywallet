import type { MetaDeExecucao } from '../../application/base-use-case';
import type { Result } from '../../shared-kernel';
import type { Conexao } from './conexao';
import type { Pool } from './pool';

export interface UnitOfWork {
  executar<T, E>(fn: (cx: Conexao) => Promise<Result<T, E>>, meta?: MetaDeExecucao): Promise<Result<T, E>>;
}

export class UnitOfWorkPostgres implements UnitOfWork {
  constructor(private readonly pool: Pool) {}

  async executar<T, E>(fn: (cx: Conexao) => Promise<Result<T, E>>): Promise<Result<T, E>> {
    const cx = await this.pool.connect();
    try {
      await cx.query('BEGIN');
      const resultado = await fn(cx);
      await cx.query(resultado.ok ? 'COMMIT' : 'ROLLBACK');
      return resultado;
    } catch (erro) {
      await cx.query('ROLLBACK').catch(() => {});
      throw erro;
    } finally {
      cx.release();
    }
  }
}
