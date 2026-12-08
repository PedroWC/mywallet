import { resumoMesQuerySchema } from '@extrato/shared';
import { zValidator } from '@hono/zod-validator';
import type { MiddlewareHandler } from 'hono';
import type { ContextoExecucao } from '../../../application/contexto';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao } from '../../../infra/http/problema';
import type { Result } from '../../../shared-kernel';
import { contextoDaRequisicao, responderResultado } from '../../identity/http/contexto-http';
import type { EntradaResumoMes, SaidaResumoMes } from '../application/consultar-resumo-mes';
import { paraResumoMesDto } from './mapeadores';

type Caso<E, S> = { rodar(entrada: E, ctx: ContextoExecucao): Promise<Result<S>> };

export type DepsRotasBudget = {
  autenticado: MiddlewareHandler;
  resumo: Caso<EntradaResumoMes, SaidaResumoMes>;
};

export function rotasBudget(v1: RotasV1, d: DepsRotasBudget): void {
  v1.get(
    '/mes/resumo',
    d.autenticado,
    zValidator('query', resumoMesQuerySchema, ganchoValidacao),
    async (c) => {
      const { competencia } = c.req.valid('query');
      const r = await d.resumo.rodar(
        competencia === undefined ? {} : { competencia },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, (s) => c.json(paraResumoMesDto(s)));
    },
  );
}
