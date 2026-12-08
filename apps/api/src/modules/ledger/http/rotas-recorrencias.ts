import {
  competenciaAlvoSchema,
  encerrarRecorrenciaSchema,
  type RecorrenciaEntrada,
  recorrenciaEntradaSchema,
} from '@extrato/shared';
import { zValidator } from '@hono/zod-validator';
import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { ContextoExecucao } from '../../../application/contexto';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { naoEncontrado, type Result } from '../../../shared-kernel';
import { contextoDaRequisicao, responderResultado } from '../../identity/http/contexto-http';
import type { EntradaAlterarSituacao } from '../application/alterar-situacao-recorrencia';
import type { EntradaAtualizarRecorrencia } from '../application/atualizar-recorrencia';
import type { EntradaEncerrarRecorrencia } from '../application/encerrar-recorrencia';
import type { EntradaGerarFixos, SaidaGerarFixos } from '../application/gerar-fixos';
import type { SaidaPrevia } from '../application/previa-geracao-fixos';
import type { RecorrenciaVisao } from '../domain/recorrencia';
import { paraPreviaDto, paraRecorrenciaDto } from './mapeadores';

type Caso<E, S> = { rodar(entrada: E, ctx: ContextoExecucao): Promise<Result<S>> };

export type DepsRotasRecorrencias = {
  autenticado: MiddlewareHandler;
  listar: Caso<Record<string, never>, RecorrenciaVisao[]>;
  criar: Caso<RecorrenciaEntrada, RecorrenciaVisao>;
  atualizar: Caso<EntradaAtualizarRecorrencia, RecorrenciaVisao>;
  situacao: Caso<EntradaAlterarSituacao, void>;
  encerrar: Caso<EntradaEncerrarRecorrencia, void>;
  excluir: Caso<{ id: number }, void>;
  previa: Caso<{ competencia: string }, SaidaPrevia>;
  gerar: Caso<EntradaGerarFixos, SaidaGerarFixos>;
};

/** `:id` malformado responde o mesmo 404 do inexistente (RN-ISO-03). */
const idValido = zValidator('param', z.object({ id: z.coerce.number().int().positive() }), (r, c) =>
  r.success ? undefined : responderProblema(c, naoEncontrado()),
);

/** HU-13 (cadastro de fixos) e HU-14 (geração do mês), UC-07. */
export function rotasRecorrencias(v1: RotasV1, d: DepsRotasRecorrencias): void {
  const { autenticado } = d;

  v1.get('/recorrencias', autenticado, async (c) => {
    const r = await d.listar.rodar({}, contextoDaRequisicao(c));
    return responderResultado(c, r, (itens) => c.json({ itens: itens.map(paraRecorrenciaDto) }));
  });

  v1.post(
    '/recorrencias',
    autenticado,
    zValidator('json', recorrenciaEntradaSchema, ganchoValidacao),
    async (c) => {
      const r = await d.criar.rodar(c.req.valid('json'), contextoDaRequisicao(c));
      return responderResultado(c, r, (v) => c.json(paraRecorrenciaDto(v), 201));
    },
  );

  v1.get(
    '/recorrencias/geracao',
    autenticado,
    zValidator('query', competenciaAlvoSchema, ganchoValidacao),
    async (c) => {
      const r = await d.previa.rodar(c.req.valid('query'), contextoDaRequisicao(c));
      return responderResultado(c, r, (p) => c.json(paraPreviaDto(p)));
    },
  );

  v1.post(
    '/recorrencias/geracao',
    autenticado,
    zValidator('json', competenciaAlvoSchema, ganchoValidacao),
    async (c) => {
      const r = await d.gerar.rodar(c.req.valid('json'), contextoDaRequisicao(c));
      return responderResultado(c, r, (v) => c.json(v));
    },
  );

  v1.put(
    '/recorrencias/:id',
    autenticado,
    idValido,
    zValidator('json', recorrenciaEntradaSchema, ganchoValidacao),
    async (c) => {
      const r = await d.atualizar.rodar(
        { id: c.req.valid('param').id, dados: c.req.valid('json') },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, (v) => c.json(paraRecorrenciaDto(v)));
    },
  );

  for (const [acao, ativa] of [
    ['pausar', false],
    ['retomar', true],
  ] as const) {
    v1.post(`/recorrencias/:id/${acao}`, autenticado, idValido, async (c) => {
      const r = await d.situacao.rodar({ id: c.req.valid('param').id, ativa }, contextoDaRequisicao(c));
      return responderResultado(c, r, () => c.body(null, 204));
    });
  }

  v1.post(
    '/recorrencias/:id/encerrar',
    autenticado,
    idValido,
    zValidator('json', encerrarRecorrenciaSchema, ganchoValidacao),
    async (c) => {
      const r = await d.encerrar.rodar(
        { id: c.req.valid('param').id, fimCompetencia: c.req.valid('json').fimCompetencia },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, () => c.body(null, 204));
    },
  );

  v1.delete('/recorrencias/:id', autenticado, idValido, async (c) => {
    const r = await d.excluir.rodar({ id: c.req.valid('param').id }, contextoDaRequisicao(c));
    return responderResultado(c, r, () => c.body(null, 204));
  });
}
