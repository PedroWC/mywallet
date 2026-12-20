import { type EtiquetaResumoDto, etiquetaEntradaSchema, idDeTextoSchema } from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { ContextoExecucao } from '../../../application/contexto';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { validar } from '../../../infra/http/validacao';
import { naoEncontrado, type Result } from '../../../shared-kernel';
import { contextoDaRequisicao, responderResultado } from '../../identity/http/contexto-http';
import type { EtiquetaResumo, EtiquetaVisao } from '../domain/etiqueta';

type Caso<E, S> = { rodar(entrada: E, ctx: ContextoExecucao): Promise<Result<S>> };

export type DepsRotasEtiquetas = {
  autenticado: MiddlewareHandler;
  listar: Caso<Record<string, never>, EtiquetaResumo[]>;
  criar: Caso<{ nome: string }, EtiquetaVisao>;
  renomear: Caso<{ id: number; nome: string }, EtiquetaVisao>;
  excluir: Caso<{ id: number }, void>;
};

/** `:id` malformado responde o mesmo 404 do inexistente (RN-ISO-03). */
const idValido = validar('param', z.object({ id: idDeTextoSchema }), (r, c) =>
  r.success ? undefined : responderProblema(c, naoEncontrado()),
);

/** #8: cadastro de etiquetas do usuário (RN-ETQ-01, RN-ETQ-04). */
export function rotasEtiquetas(v1: RotasV1, d: DepsRotasEtiquetas): void {
  const { autenticado } = d;

  v1.get('/etiquetas', autenticado, async (c) => {
    const r = await d.listar.rodar({}, contextoDaRequisicao(c));
    return responderResultado(c, r, (itens) =>
      c.json({ itens: itens.map((e): EtiquetaResumoDto => ({ ...e })) }),
    );
  });

  v1.post('/etiquetas', autenticado, validar('json', etiquetaEntradaSchema, ganchoValidacao), async (c) => {
    const r = await d.criar.rodar(c.req.valid('json'), contextoDaRequisicao(c));
    return responderResultado(c, r, (e) =>
      c.json({ id: e.id, nome: e.nome, quantidade: 0, total: 0 } satisfies EtiquetaResumoDto, 201),
    );
  });

  v1.patch(
    '/etiquetas/:id',
    autenticado,
    idValido,
    validar('json', etiquetaEntradaSchema, ganchoValidacao),
    async (c) => {
      const r = await d.renomear.rodar(
        { id: c.req.valid('param').id, nome: c.req.valid('json').nome },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, (e) => c.json({ id: e.id, nome: e.nome }));
    },
  );

  v1.delete('/etiquetas/:id', autenticado, idValido, async (c) => {
    const r = await d.excluir.rodar({ id: c.req.valid('param').id }, contextoDaRequisicao(c));
    return responderResultado(c, r, () => c.body(null, 204));
  });
}
