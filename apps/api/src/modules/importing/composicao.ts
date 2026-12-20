import type { MiddlewareHandler } from 'hono';
import type { GuardaDeCota } from '../../application/cota';
import type { DadosDoUsuarioDoModulo } from '../../application/dados-do-usuario';
import type { RotasV1 } from '../../infra/http/app';
import type { Conexao } from '../../infra/postgres/conexao';
import { GuardaDeCotaPostgres } from '../../infra/postgres/guarda-de-cota-postgres';
import type { Pool } from '../../infra/postgres/pool';
import { UnitOfWorkPostgres } from '../../infra/postgres/unit-of-work';
import { UnitOfWorkComCota } from '../../infra/postgres/unit-of-work-com-cota';
import { sha256Hex } from '../../infra/sha256';
import { type Relogio, relogioDoSistema } from '../../shared-kernel';
import type { GravadorDeImportados } from '../ledger/application/importacao-lancamentos';
import type { ConsultaCadastros } from '../registry/application/consulta-cadastros';
import type { DepsImporting } from './application/deps';
import { ImportarPlanilha } from './application/importar-planilha';
import { PreviaPlanilha } from './application/previa-planilha';
import { rotasImporting } from './http/rotas';
import { DadosImportingPostgres } from './infra/dados-do-usuario-postgres';
import { ImportacaoRepositorioPostgres } from './infra/importacao-repositorio-postgres';
import { LeitorExcelJs } from './infra/leitor-exceljs';

export type ModuloImporting = { montarRotas(v1: RotasV1, autenticado: MiddlewareHandler): void };

type DepsExternas = {
  consultaCadastros: (cx: Conexao, usuarioId: number) => ConsultaCadastros;
  gravadorDeImportados: (cx: Conexao, usuarioId: number) => GravadorDeImportados;
  relogio?: Relogio;
  guarda?: GuardaDeCota<Conexao>;
};

export function criarDepsImporting(d: DepsExternas): DepsImporting<Conexao> {
  return {
    guarda: d.guarda ?? new GuardaDeCotaPostgres(d.relogio ?? relogioDoSistema()),
    leitor: new LeitorExcelJs(),
    cadastros: d.consultaCadastros,
    gravador: d.gravadorDeImportados,
    importacoes: (cx, usuarioId) => new ImportacaoRepositorioPostgres(cx, usuarioId),
    sha256: sha256Hex,
  };
}

export function criarModuloImporting(d: DepsExternas & { pool: Pool }): ModuloImporting {
  const deps = criarDepsImporting(d);
  const uow = new UnitOfWorkComCota(new UnitOfWorkPostgres(d.pool), deps.guarda);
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
  return new DadosImportingPostgres();
}
