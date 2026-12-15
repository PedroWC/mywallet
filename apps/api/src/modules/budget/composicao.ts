import type { MiddlewareHandler } from 'hono';
import type { RotasV1 } from '../../infra/http/app';
import type { Conexao } from '../../infra/oracle/conexao';
import type { Pool } from '../../infra/oracle/pool';
import { UnitOfWorkOracle } from '../../infra/oracle/unit-of-work';
import type { Relogio } from '../../shared-kernel';
import type { ConsultaCadastros } from '../registry/application/consulta-cadastros';
import type { ConsultaAReceber } from '../settlement/application/consulta-a-receber';
import { ConsultarResumoMes } from './application/consultar-resumo-mes';
import type { DepsBudget } from './application/deps';
import { rotasBudget } from './http/rotas';
import { ConsultaResumoOracle } from './infra/consulta-resumo-oracle';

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
    relogio: d.relogio,
  };
  return {
    montarRotas(v1, autenticado) {
      rotasBudget(v1, { autenticado, resumo: new ConsultarResumoMes(uow, deps) });
    },
  };
}
