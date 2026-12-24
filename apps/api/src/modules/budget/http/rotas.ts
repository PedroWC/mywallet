import {
  type CategoriasAnuaisDto,
  idDeTextoSchema,
  type MetaReservaEntrada,
  metaReservaSchema,
  relatorioAnualQuerySchema,
  resumoMesQuerySchema,
  tetoCategoriaSchema,
} from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { ContextoExecucao } from '../../../application/contexto';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { validar } from '../../../infra/http/validacao';
import { naoEncontrado, type Result } from '../../../shared-kernel';
import { contextoDaRequisicao, responderResultado } from '../../identity/http/contexto-http';
import type { SaidaReserva } from '../application/consultar-reserva';
import type { EntradaResumoMes, SaidaResumoMes } from '../application/consultar-resumo-mes';
import type { EntradaDefinirTeto } from '../application/definir-teto';
import type { TetoDaCategoria } from '../application/listar-tetos';
import type { CategoriasDoAno, RelatorioAnual } from '../domain';
import { paraRelatorioAnualDto, paraReservaDto, paraResumoMesDto, paraTetoCategoriaDto } from './mapeadores';

type Caso<E, S> = { rodar(entrada: E, ctx: ContextoExecucao): Promise<Result<S>> };

export type DepsRotasBudget = {
  autenticado: MiddlewareHandler;
  resumo: Caso<EntradaResumoMes, SaidaResumoMes>;
  reserva: Caso<undefined, SaidaReserva>;
  definirMeta: Caso<MetaReservaEntrada, SaidaReserva>;
  tetos: Caso<undefined, TetoDaCategoria[]>;
  definirTeto: Caso<EntradaDefinirTeto, TetoDaCategoria>;
  relatorioAnual: Caso<{ ano: number }, RelatorioAnual>;
  categoriasDoAno: Caso<{ ano: number }, CategoriasDoAno>;
};

/** Id malformado responde o mesmo 404 do inexistente (RN-ISO-03). */
const categoriaParam = validar('param', z.object({ categoriaId: idDeTextoSchema }), (r, c) =>
  r.success ? undefined : responderProblema(c, naoEncontrado()),
);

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

  v1.get('/tetos', d.autenticado, async (c) => {
    const r = await d.tetos.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, (s) => c.json({ itens: s.map(paraTetoCategoriaDto) }));
  });

  v1.put(
    '/tetos/:categoriaId',
    d.autenticado,
    categoriaParam,
    validar('json', tetoCategoriaSchema, ganchoValidacao),
    async (c) => {
      const { categoriaId } = c.req.valid('param');
      const { valor } = c.req.valid('json');
      const r = await d.definirTeto.rodar({ categoriaId, valor }, contextoDaRequisicao(c));
      return responderResultado(c, r, (s) => c.json(paraTetoCategoriaDto(s)));
    },
  );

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
