import type { Conexao } from '../../../infra/oracle/conexao';
import type { RepositoriosLedger } from '../domain/repositorios';
import { IdempotenciaRepositorioOracle } from './idempotencia-repositorio-oracle';
import { LancamentoRepositorioOracle } from './lancamento-repositorio-oracle';

export function criarRepositoriosLedger(cx: Conexao, usuarioId: number): RepositoriosLedger {
  return {
    lancamentos: new LancamentoRepositorioOracle(cx, usuarioId),
    idempotencia: new IdempotenciaRepositorioOracle(cx, usuarioId),
  };
}
