import type { Conexao } from '../../../infra/oracle/conexao';
import type {
  RepositorioParcelamentos,
  RepositorioRecorrencias,
  RepositoriosLedger,
} from '../domain/repositorios';
import { IdempotenciaRepositorioOracle } from './idempotencia-repositorio-oracle';
import { LancamentoRepositorioOracle } from './lancamento-repositorio-oracle';

function pendente<T extends object>(): T {
  return new Proxy({} as T, {
    get: (_, prop) => () => {
      throw new Error(`Task 4: ${String(prop)} ainda não implementado`);
    },
  });
}

export function criarRepositoriosLedger(cx: Conexao, usuarioId: number): RepositoriosLedger {
  return {
    lancamentos: new LancamentoRepositorioOracle(cx, usuarioId),
    idempotencia: new IdempotenciaRepositorioOracle(cx, usuarioId),
    // Stubs até a Task 4.
    recorrencias: pendente<RepositorioRecorrencias>(),
    parcelamentos: pendente<RepositorioParcelamentos>(),
  };
}
