import { acertoEntradaSchema } from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { ContextoExecucao } from '../../../application/contexto';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { validar } from '../../../infra/http/validacao';
import { naoEncontrado, type Result } from '../../../shared-kernel';
import { contextoDaRequisicao, responderResultado } from '../../identity/http/contexto-http';
import type { SaidaExtrato } from '../application/consultar-extrato';
import type { SaidaListarAReceber } from '../application/listar-a-receber';
import type { EntradaRegistrarAcerto, SaidaRegistrarAcerto } from '../application/registrar-acerto';
import { paraAcertoDto, paraAReceberDto, paraExtratoDto } from './mapeadores';

type Caso<E, S> = { rodar(entrada: E, ctx: ContextoExecucao): Promise<Result<S>> };

export type DepsRotasSettlement = {
  autenticado: MiddlewareHandler;
  listar: Caso<Record<string, never>, SaidaListarAReceber>;
  extrato: Caso<{ responsavelId: number }, SaidaExtrato>;
  registrar: Caso<EntradaRegistrarAcerto, SaidaRegistrarAcerto>;
  excluir: Caso<{ id: number }, void>;
};

/** Id malformado responde o mesmo 404 do inexistente (RN-ISO-03). */
const idDe = (nome: 'id' | 'responsavelId') =>
  validar('param', z.object({ [nome]: z.coerce.number().int().positive() }), (r, c) =>
    r.success ? undefined : responderProblema(c, naoEncontrado()),
  );

/** HU-23, UC-13. `/a-receber/acertos/:id` vem antes de `/a-receber/:responsavelId`. */
export function rotasSettlement(v1: RotasV1, d: DepsRotasSettlement): void {
  const { autenticado } = d;

  v1.get('/a-receber', autenticado, async (c) => {
    const r = await d.listar.rodar({}, contextoDaRequisicao(c));
    return responderResultado(c, r, (s) => c.json(paraAReceberDto(s)));
  });

  v1.delete('/a-receber/acertos/:id', autenticado, idDe('id'), async (c) => {
    const { id } = c.req.valid('param') as { id: number };
    const r = await d.excluir.rodar({ id }, contextoDaRequisicao(c));
    return responderResultado(c, r, () => c.body(null, 204));
  });

  v1.get('/a-receber/:responsavelId', autenticado, idDe('responsavelId'), async (c) => {
    const { responsavelId } = c.req.valid('param') as { responsavelId: number };
    const r = await d.extrato.rodar({ responsavelId }, contextoDaRequisicao(c));
    return responderResultado(c, r, (e) => c.json(paraExtratoDto(e)));
  });

  v1.post(
    '/a-receber/:responsavelId/acertos',
    autenticado,
    idDe('responsavelId'),
    validar('json', acertoEntradaSchema, ganchoValidacao),
    async (c) => {
      const { responsavelId } = c.req.valid('param') as { responsavelId: number };
      const r = await d.registrar.rodar(
        { responsavelId, dados: c.req.valid('json'), chave: c.req.header('Idempotency-Key') ?? null },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, ({ acerto, repetido }) => {
        if (repetido) c.header('Idempotency-Replayed', 'true');
        return c.json(paraAcertoDto(acerto), 201);
      });
    },
  );
}
