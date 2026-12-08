import type { Result } from '../../shared-kernel';
import type { Conexao } from './conexao';
import type { Pool } from './pool';

export interface UnitOfWork {
  executar<T, E>(fn: (cx: Conexao) => Promise<Result<T, E>>): Promise<Result<T, E>>;
}

export class UnitOfWorkOracle implements UnitOfWork {
  constructor(private readonly pool: Pool) {}

  async executar<T, E>(fn: (cx: Conexao) => Promise<Result<T, E>>): Promise<Result<T, E>> {
    const cx = await this.pool.getConnection();
    try {
      const resultado = await fn(cx);
      if (resultado.ok) await cx.commit();
      else await cx.rollback();
      return resultado;
    } catch (erro) {
      await cx.rollback().catch(() => {});
      throw erro;
    } finally {
      await cx.close();
    }
  }
}
