import type { MiddlewareHandler } from 'hono';
import type { RotasV1 } from '../../infra/http/app';
import type { Conexao } from '../../infra/oracle/conexao';
import type { Pool } from '../../infra/oracle/pool';
import { UnitOfWorkOracle } from '../../infra/oracle/unit-of-work';
import { sha256Hex } from '../../infra/sha256';
import type { Relogio } from '../../shared-kernel';
import type { LancamentoGateway } from '../ledger/application/lancamento-gateway';
import type { ConsultaCadastros } from '../registry/application/consulta-cadastros';
import { ConsultarConferencia } from './application/consultar-conferencia';
import type { DepsStatement } from './application/deps';
import { ImportarFatura } from './application/importar-fatura';
import { ListarCandidatos } from './application/listar-candidatos';
import { ListarFaturas } from './application/listar-faturas';
import { ReprocessarFatura } from './application/reprocessar-fatura';
import { ResolverItem } from './application/resolver-item';
import { type ExtratorTextoPdf, ParserGenerico, ParserRegistry } from './domain';
import { rotasStatement } from './http/rotas';
import { ExtratorUnpdf } from './infra/extrator-unpdf';
import { FaturaRepositorioOracle } from './infra/fatura-repositorio-oracle';

export type ModuloStatement = { montarRotas(v1: RotasV1, autenticado: MiddlewareHandler): void };

type DepsExternas = {
  relogio: Relogio;
  consultaCadastros: (cx: Conexao, usuarioId: number) => ConsultaCadastros;
  lancamentoGateway: (cx: Conexao, usuarioId: number) => LancamentoGateway;
  /** Substituível em teste. */
  extrator?: ExtratorTextoPdf;
};

export function criarDepsStatement(d: DepsExternas): DepsStatement<Conexao> {
  return {
    extrator: d.extrator ?? new ExtratorUnpdf(),
    // Q-01: sem parsers específicos ainda; o genérico é o fallback de todos os emissores.
    parsers: new ParserRegistry([], new ParserGenerico()),
    faturas: (cx, usuarioId) => new FaturaRepositorioOracle(cx, usuarioId, () => d.relogio.agora()),
    lancamentos: d.lancamentoGateway,
    cadastros: d.consultaCadastros,
    relogio: d.relogio,
    sha256: sha256Hex,
  };
}

export function criarModuloStatement(d: DepsExternas & { pool: Pool }): ModuloStatement {
  const uow = new UnitOfWorkOracle(d.pool);
  const deps = criarDepsStatement(d);
  return {
    montarRotas(v1, autenticado) {
      rotasStatement(v1, {
        autenticado,
        importar: new ImportarFatura(uow, deps),
        listar: new ListarFaturas(uow, deps),
        consultar: new ConsultarConferencia(uow, deps),
        candidatos: new ListarCandidatos(uow, deps),
        resolver: new ResolverItem(uow, deps),
        reprocessar: new ReprocessarFatura(uow, deps),
      });
    },
  };
}
