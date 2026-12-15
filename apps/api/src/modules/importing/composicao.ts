import type { MiddlewareHandler } from 'hono';
import type { DadosDoUsuarioDoModulo } from '../../application/dados-do-usuario';
import type { RotasV1 } from '../../infra/http/app';
import type { Conexao } from '../../infra/oracle/conexao';
import type { Pool } from '../../infra/oracle/pool';
import { UnitOfWorkOracle } from '../../infra/oracle/unit-of-work';
import { sha256Hex } from '../../infra/sha256';
import type { GravadorDeImportados } from '../ledger/application/importacao-lancamentos';
import type { ConsultaCadastros } from '../registry/application/consulta-cadastros';
import type { DepsImporting } from './application/deps';
import { ImportarPlanilha } from './application/importar-planilha';
import { PreviaPlanilha } from './application/previa-planilha';
import { rotasImporting } from './http/rotas';
import { DadosImportingOracle } from './infra/dados-do-usuario-oracle';
import { ImportacaoRepositorioOracle } from './infra/importacao-repositorio-oracle';
import { LeitorExcelJs } from './infra/leitor-exceljs';

export type ModuloImporting = { montarRotas(v1: RotasV1, autenticado: MiddlewareHandler): void };

type DepsExternas = {
  consultaCadastros: (cx: Conexao, usuarioId: number) => ConsultaCadastros;
  gravadorDeImportados: (cx: Conexao, usuarioId: number) => GravadorDeImportados;
};

export function criarDepsImporting(d: DepsExternas): DepsImporting<Conexao> {
  return {
    leitor: new LeitorExcelJs(),
    cadastros: d.consultaCadastros,
    gravador: d.gravadorDeImportados,
    importacoes: (cx, usuarioId) => new ImportacaoRepositorioOracle(cx, usuarioId),
    sha256: sha256Hex,
  };
}

export function criarModuloImporting(d: DepsExternas & { pool: Pool }): ModuloImporting {
  const uow = new UnitOfWorkOracle(d.pool);
  const deps = criarDepsImporting(d);
  return {
    montarRotas(v1, autenticado) {
      rotasImporting(v1, {
        autenticado,
        previa: new PreviaPlanilha(uow, deps),
        importar: new ImportarPlanilha(uow, deps),
      });
    },
  };
}

/** Exportação e remoção dos dados do usuário nas tabelas de `importing` (RF-CFG-02/03). */
export function dadosDoUsuario(): DadosDoUsuarioDoModulo<Conexao> {
  return new DadosImportingOracle();
}
