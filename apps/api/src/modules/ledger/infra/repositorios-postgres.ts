import type { Conexao } from '../../../infra/postgres/conexao';
import type { RepositoriosLedger } from '../domain/repositorios';
import { AbastecimentoRepositorioPostgres } from './abastecimento-repositorio-postgres';
import { DivisaoRepositorioPostgres } from './divisao-repositorio-postgres';
import { EtiquetaRepositorioPostgres } from './etiqueta-repositorio-postgres';
import { IdempotenciaRepositorioPostgres } from './idempotencia-repositorio-postgres';
import { LancamentoRepositorioPostgres } from './lancamento-repositorio-postgres';
import { LixeiraPostgres } from './lixeira-postgres';
import { ParcelamentoRepositorioPostgres } from './parcelamento-repositorio-postgres';
import { RecorrenciaRepositorioPostgres } from './recorrencia-repositorio-postgres';

export function criarRepositoriosLedger(cx: Conexao, usuarioId: number): RepositoriosLedger {
  return {
    lancamentos: new LancamentoRepositorioPostgres(cx, usuarioId),
    idempotencia: new IdempotenciaRepositorioPostgres(cx, usuarioId),
    recorrencias: new RecorrenciaRepositorioPostgres(cx, usuarioId),
    parcelamentos: new ParcelamentoRepositorioPostgres(cx, usuarioId),
    abastecimentos: new AbastecimentoRepositorioPostgres(cx, usuarioId),
    divisoes: new DivisaoRepositorioPostgres(cx, usuarioId),
    etiquetas: new EtiquetaRepositorioPostgres(cx, usuarioId),
    lixeira: new LixeiraPostgres(cx, usuarioId),
  };
}
