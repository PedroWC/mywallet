import type { Result } from '../../shared-kernel';
import type { Conexao } from './conexao';
import { ehFalhaDeSerializacao } from './erros-oracle';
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

/**
 * UoW para transações SERIALIZABLE: repete a unidade inteira (conexão e transação novas) quando o
 * Oracle recusa com ORA-08177, até `tentativas` vezes. Só para casos sem efeito fora do banco.
 */
export class UnitOfWorkSerializavelOracle implements UnitOfWork {
  private readonly base: UnitOfWorkOracle;

  constructor(
    pool: Pool,
    private readonly tentativas = 3,
  ) {
    this.base = new UnitOfWorkOracle(pool);
  }

  async executar<T, E>(fn: (cx: Conexao) => Promise<Result<T, E>>): Promise<Result<T, E>> {
    for (let i = 1; ; i += 1) {
      try {
        return await this.base.executar(fn);
      } catch (erro) {
        if (i >= this.tentativas || !ehFalhaDeSerializacao(erro)) throw erro;
      }
    }
  }
}
