import type { Conexao } from '../../../infra/oracle/conexao';
import type { RepositoriosLedger } from '../domain/repositorios';
import { IdempotenciaRepositorioOracle } from './idempotencia-repositorio-oracle';
import { LancamentoRepositorioOracle } from './lancamento-repositorio-oracle';
import { ParcelamentoRepositorioOracle } from './parcelamento-repositorio-oracle';
import { RecorrenciaRepositorioOracle } from './recorrencia-repositorio-oracle';

export function criarRepositoriosLedger(cx: Conexao, usuarioId: number): RepositoriosLedger {
  return {
    lancamentos: new LancamentoRepositorioOracle(cx, usuarioId),
    idempotencia: new IdempotenciaRepositorioOracle(cx, usuarioId),
    recorrencias: new RecorrenciaRepositorioOracle(cx, usuarioId),
    parcelamentos: new ParcelamentoRepositorioOracle(cx, usuarioId),
  };
}
