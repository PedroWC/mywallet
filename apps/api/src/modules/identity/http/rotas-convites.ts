import { aceitarConviteSchema, type ConvitePublicoDto, tokenSchema } from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { validar } from '../../../infra/http/validacao';
import type { AceitarConvite } from '../application/aceitar-convite';
import type { ConsultarConvite } from '../application/consultar-convite';
import { conviteInvalido } from '../domain/erros';
import { contextoDaRequisicao, responderResultado, userAgentDe } from './contexto-http';
import { responderSessao } from './rotas-auth';

export type DepsRotasConvites = {
  consultarConvite: Pick<ConsultarConvite<unknown>, 'rodar'>;
  aceitarConvite: Pick<AceitarConvite<unknown>, 'rodar'>;
  limitePublico: MiddlewareHandler;
};

/** Token malformado recebe o mesmo 404 do token desconhecido. */
const tokenValido = validar('param', z.object({ token: tokenSchema }), (resultado, c) =>
  resultado.success ? undefined : responderProblema(c, conviteInvalido()),
);

export function rotasConvites(v1: RotasV1, d: DepsRotasConvites): void {
  v1.get('/convites/:token', d.limitePublico, tokenValido, async (c) => {
    const r = await d.consultarConvite.rodar(c.req.valid('param'), contextoDaRequisicao(c));
    return responderResultado(c, r, (v) => {
      const dto: ConvitePublicoDto = { email: v.email, papel: v.papel };
      return c.json(dto);
    });
  });

  v1.post(
    '/convites/:token/aceitar',
    d.limitePublico,
    tokenValido,
    validar('json', aceitarConviteSchema, ganchoValidacao),
    async (c) => {
      const { token } = c.req.valid('param');
      const { nome, senha } = c.req.valid('json');
      const r = await d.aceitarConvite.rodar(
        { token, nome, senha, userAgent: userAgentDe(c) },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, (s) => responderSessao(c, s, 201));
    },
  );
}
