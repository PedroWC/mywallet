import {
  criarTokenApiSchema,
  idDeTextoSchema,
  type TokenApiCriadoDto,
  type TokenApiDto,
} from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { validar } from '../../../infra/http/validacao';
import { naoEncontrado } from '../../../shared-kernel';
import type { CriarTokenApi } from '../application/criar-token-api';
import type { ListarTokensApi } from '../application/listar-tokens-api';
import type { RevogarTokenApi } from '../application/revogar-token-api';
import { statusDoTokenApi, type TokenApi } from '../domain/token-api';
import { contextoDaRequisicao, responderResultado } from './contexto-http';

type Caso<T extends { rodar: unknown }> = Pick<T, 'rodar'>;

export type DepsRotasTokensApi = {
  criar: Caso<CriarTokenApi<unknown>>;
  listar: Caso<ListarTokensApi<unknown>>;
  revogar: Caso<RevogarTokenApi<unknown>>;
  /** Só sessão de pessoa (JWT): o token de API nunca gere tokens (CA-03). */
  autenticado: MiddlewareHandler;
  /** Tem de ser a mesma referência de relógio dos casos de uso, para o `status` bater com a regra. */
  agora: () => Date;
};

const paraDto = (t: TokenApi, agora: Date): TokenApiDto => ({
  id: t.id,
  nome: t.nome,
  prefixo: t.prefixo,
  escopos: [...t.escopos],
  status: statusDoTokenApi(t, agora),
  expiraEm: t.expiraEm.toISOString(),
  ultimoUsoEm: t.ultimoUsoEm?.toISOString() ?? null,
  revogadoEm: t.revogadoEm?.toISOString() ?? null,
  criadoEm: t.criadoEm.toISOString(),
});

/** `:id` malformado responde o mesmo 404 do inexistente (RN-ISO-03). */
const idValido = validar('param', z.object({ id: idDeTextoSchema }), (r, c) =>
  r.success ? undefined : responderProblema(c, naoEncontrado()),
);

export function rotasTokensApi(v1: RotasV1, d: DepsRotasTokensApi): void {
  v1.post('/tokens-api', d.autenticado, validar('json', criarTokenApiSchema, ganchoValidacao), async (c) => {
    const r = await d.criar.rodar(c.req.valid('json'), contextoDaRequisicao(c));
    return responderResultado(c, r, ({ token, claro }) => {
      const corpo: TokenApiCriadoDto = { ...paraDto(token, d.agora()), token: claro };
      c.header('Cache-Control', 'no-store');
      return c.json(corpo, 201);
    });
  });

  v1.get('/tokens-api', d.autenticado, async (c) => {
    const r = await d.listar.rodar({}, contextoDaRequisicao(c));
    return responderResultado(c, r, (tokens) => {
      const agora = d.agora();
      return c.json({ itens: tokens.map((t) => paraDto(t, agora)) });
    });
  });

  v1.delete('/tokens-api/:id', d.autenticado, idValido, async (c) => {
    const r = await d.revogar.rodar({ id: c.req.valid('param').id }, contextoDaRequisicao(c));
    return responderResultado(c, r, () => c.body(null, 204));
  });
}
