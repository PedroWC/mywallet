import {
  type CategoriasAnuaisDto,
  type MetaReservaEntrada,
  metaReservaSchema,
  relatorioAnualQuerySchema,
  resumoMesQuerySchema,
} from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import type { ContextoExecucao } from '../../../application/contexto';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao } from '../../../infra/http/problema';
import { validar } from '../../../infra/http/validacao';
import type { Result } from '../../../shared-kernel';
import { contextoDaRequisicao, responderResultado } from '../../identity/http/contexto-http';
import type { SaidaReserva } from '../application/consultar-reserva';
import type { EntradaResumoMes, SaidaResumoMes } from '../application/consultar-resumo-mes';
import type { CategoriasDoAno, RelatorioAnual } from '../domain';
import { paraRelatorioAnualDto, paraReservaDto, paraResumoMesDto } from './mapeadores';

type Caso<E, S> = { rodar(entrada: E, ctx: ContextoExecucao): Promise<Result<S>> };

export type DepsRotasBudget = {
  autenticado: MiddlewareHandler;
  resumo: Caso<EntradaResumoMes, SaidaResumoMes>;
  reserva: Caso<undefined, SaidaReserva>;
  definirMeta: Caso<MetaReservaEntrada, SaidaReserva>;
  relatorioAnual: Caso<{ ano: number }, RelatorioAnual>;
  categoriasDoAno: Caso<{ ano: number }, CategoriasDoAno>;
};

export function rotasBudget(v1: RotasV1, d: DepsRotasBudget): void {
  v1.get('/mes/resumo', d.autenticado, validar('query', resumoMesQuerySchema, ganchoValidacao), async (c) => {
    const { competencia } = c.req.valid('query');
    const r = await d.resumo.rodar(competencia === undefined ? {} : { competencia }, contextoDaRequisicao(c));
    return responderResultado(c, r, (s) => c.json(paraResumoMesDto(s)));
  });

  v1.get('/reserva', d.autenticado, async (c) => {
    const r = await d.reserva.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, (s) => c.json(paraReservaDto(s)));
  });

  v1.put('/reserva/meta', d.autenticado, validar('json', metaReservaSchema, ganchoValidacao), async (c) => {
    const r = await d.definirMeta.rodar(c.req.valid('json'), contextoDaRequisicao(c));
    return responderResultado(c, r, (s) => c.json(paraReservaDto(s)));
  });

  v1.get(
    '/relatorios/anual',
    d.autenticado,
    validar('query', relatorioAnualQuerySchema, ganchoValidacao),
    async (c) => {
      const r = await d.relatorioAnual.rodar(c.req.valid('query'), contextoDaRequisicao(c));
      return responderResultado(c, r, (s) => c.json(paraRelatorioAnualDto(s)));
    },
  );

  v1.get(
    '/relatorios/anual/categorias',
    d.autenticado,
    validar('query', relatorioAnualQuerySchema, ganchoValidacao),
    async (c) => {
      const r = await d.categoriasDoAno.rodar(c.req.valid('query'), contextoDaRequisicao(c));
      return responderResultado(c, r, (s) => c.json(s satisfies CategoriasAnuaisDto));
    },
  );
}
