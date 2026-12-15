import type { MiddlewareHandler } from 'hono';
import type { DadosDoUsuarioDoModulo } from '../../application/dados-do-usuario';
import type { RotasV1 } from '../../infra/http/app';
import type { Conexao } from '../../infra/oracle/conexao';
import type { Pool } from '../../infra/oracle/pool';
import { UnitOfWorkOracle } from '../../infra/oracle/unit-of-work';
import type { Relogio } from '../../shared-kernel';
import type { ConsultaCadastros } from '../registry/application/consulta-cadastros';
import type { ConsultaAReceber } from '../settlement/application/consulta-a-receber';
import { ConsultarRelatorioAnual } from './application/consultar-relatorio-anual';
import { ConsultarReserva } from './application/consultar-reserva';
import { ConsultarResumoMes } from './application/consultar-resumo-mes';
import { DefinirMetaReserva } from './application/definir-meta-reserva';
import type { DepsBudget } from './application/deps';
import { rotasBudget } from './http/rotas';
import { ConsultaAnualOracle } from './infra/consulta-anual-oracle';
import { ConsultaReservaOracle } from './infra/consulta-reserva-oracle';
import { ConsultaResumoOracle } from './infra/consulta-resumo-oracle';
import { DadosBudgetOracle } from './infra/dados-do-usuario-oracle';
import { RepositorioMetasOracle } from './infra/meta-repositorio-oracle';

export type ModuloBudget = { montarRotas(v1: RotasV1, autenticado: MiddlewareHandler): void };

/** `budget` só lê, por SQL agregado (docs/06); preferências vêm da porta do `registry`. */
export function criarModuloBudget(d: {
  pool: Pool;
  relogio: Relogio;
  consultaCadastros: (cx: Conexao, usuarioId: number) => ConsultaCadastros;
  consultaAReceber: (cx: Conexao, usuarioId: number) => ConsultaAReceber;
}): ModuloBudget {
  const uow = new UnitOfWorkOracle(d.pool);
  const deps: DepsBudget<Conexao> = {
    consulta: (cx, usuarioId) => new ConsultaResumoOracle(cx, usuarioId),
    cadastros: d.consultaCadastros,
    aReceber: d.consultaAReceber,
    reserva: (cx, usuarioId) => new ConsultaReservaOracle(cx, usuarioId),
    anual: (cx, usuarioId) => new ConsultaAnualOracle(cx, usuarioId),
    metas: (cx, usuarioId) => new RepositorioMetasOracle(cx, usuarioId),
    relogio: d.relogio,
  };
  return {
    montarRotas(v1, autenticado) {
      rotasBudget(v1, {
        autenticado,
        resumo: new ConsultarResumoMes(uow, deps),
        reserva: new ConsultarReserva(uow, deps),
        relatorioAnual: new ConsultarRelatorioAnual(uow, deps),
        definirMeta: new DefinirMetaReserva(uow, deps),
      });
    },
  };
}

/** Exportação e remoção dos dados do usuário nas tabelas de `budget` (RF-CFG-02/03). */
export function dadosDoUsuario(): DadosDoUsuarioDoModulo<Conexao> {
  return new DadosBudgetOracle();
}
