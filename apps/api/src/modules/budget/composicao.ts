import type { MiddlewareHandler } from 'hono';
import type { GuardaDeCota } from '../../application/cota';
import type { DadosDoUsuarioDoModulo } from '../../application/dados-do-usuario';
import type { RotasV1 } from '../../infra/http/app';
import type { Conexao } from '../../infra/postgres/conexao';
import { GuardaDeCotaPostgres } from '../../infra/postgres/guarda-de-cota-postgres';
import type { Pool } from '../../infra/postgres/pool';
import { UnitOfWorkPostgres } from '../../infra/postgres/unit-of-work';
import { UnitOfWorkComCota } from '../../infra/postgres/unit-of-work-com-cota';
import type { Relogio } from '../../shared-kernel';
import type { ConsultaCadastros } from '../registry/application/consulta-cadastros';
import type { ConsultaAReceber } from '../settlement/application/consulta-a-receber';
import { ConsultarCategoriasDoAno } from './application/consultar-categorias-do-ano';
import { ConsultarRelatorioAnual } from './application/consultar-relatorio-anual';
import { ConsultarReserva } from './application/consultar-reserva';
import { ConsultarResumoMes } from './application/consultar-resumo-mes';
import { DefinirMetaReserva } from './application/definir-meta-reserva';
import { DefinirTeto } from './application/definir-teto';
import type { DepsBudget } from './application/deps';
import { ListarTetos } from './application/listar-tetos';
import { rotasBudget } from './http/rotas';
import { ConsultaAnualPostgres } from './infra/consulta-anual-postgres';
import { ConsultaReservaPostgres } from './infra/consulta-reserva-postgres';
import { ConsultaResumoPostgres } from './infra/consulta-resumo-postgres';
import { DadosBudgetPostgres } from './infra/dados-do-usuario-postgres';
import { RepositorioMetasPostgres } from './infra/meta-repositorio-postgres';
import { RepositorioTetosPostgres } from './infra/teto-repositorio-postgres';

export type ModuloBudget = { montarRotas(v1: RotasV1, autenticado: MiddlewareHandler): void };

/** `budget` só lê, por SQL agregado (docs/06); preferências vêm da porta do `registry`. */
export function criarModuloBudget(d: {
  pool: Pool;
  relogio: Relogio;
  consultaCadastros: (cx: Conexao, usuarioId: number) => ConsultaCadastros;
  consultaAReceber: (cx: Conexao, usuarioId: number) => ConsultaAReceber;
  guarda?: GuardaDeCota<Conexao>;
}): ModuloBudget {
  const guarda = d.guarda ?? new GuardaDeCotaPostgres(d.relogio);
  const uow = new UnitOfWorkComCota(new UnitOfWorkPostgres(d.pool), guarda);
  const deps: DepsBudget<Conexao> = {
    guarda,
    consulta: (cx, usuarioId) => new ConsultaResumoPostgres(cx, usuarioId),
    cadastros: d.consultaCadastros,
    aReceber: d.consultaAReceber,
    reserva: (cx, usuarioId) => new ConsultaReservaPostgres(cx, usuarioId),
    anual: (cx, usuarioId) => new ConsultaAnualPostgres(cx, usuarioId),
    metas: (cx, usuarioId) => new RepositorioMetasPostgres(cx, usuarioId),
    tetos: (cx, usuarioId) => new RepositorioTetosPostgres(cx, usuarioId),
    relogio: d.relogio,
  };
  return {
    montarRotas(v1, autenticado) {
      rotasBudget(v1, {
        autenticado,
        resumo: new ConsultarResumoMes(uow, deps),
        reserva: new ConsultarReserva(uow, deps),
        relatorioAnual: new ConsultarRelatorioAnual(uow, deps),
        categoriasDoAno: new ConsultarCategoriasDoAno(uow, deps),
        definirMeta: new DefinirMetaReserva(uow, deps),
        tetos: new ListarTetos(uow, deps),
        definirTeto: new DefinirTeto(uow, deps),
      });
    },
  };
}

/** Exportação e remoção dos dados do usuário nas tabelas de `budget` (RF-CFG-02/03). */
export function dadosDoUsuario(): DadosDoUsuarioDoModulo<Conexao> {
  return new DadosBudgetPostgres();
}
