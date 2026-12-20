import type { MiddlewareHandler } from 'hono';
import type { RotasV1 } from '../../../infra/http/app';
import type { ConsultarMeuPlano } from '../application/consultar-meu-plano';
import { contextoDaRequisicao, responderResultado } from './contexto-http';
import { paraMeuPlanoDto } from './mapeadores';

export type DepsRotasPlano = {
  consultar: Pick<ConsultarMeuPlano<unknown>, 'rodar'>;
  /** Só sessão de pessoa; o plano e o uso são os do dono do token, vindos do contexto (RN-ISO-01). */
  autenticado: MiddlewareHandler;
};

export function rotasPlano(v1: RotasV1, d: DepsRotasPlano): void {
  v1.get('/eu/plano', d.autenticado, async (c) => {
    const r = await d.consultar.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, (p) => c.json(paraMeuPlanoDto(p)));
  });
}
