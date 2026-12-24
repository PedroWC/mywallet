import type { Hook } from '@hono/zod-validator';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { z } from 'zod';
import { ErroDeNegocio, type TipoErro } from '../../shared-kernel';

export const STATUS_POR_TIPO: Record<TipoErro, number> = {
  VALIDACAO: 400,
  NAO_AUTENTICADO: 401,
  PROIBIDO: 403,
  NAO_ENCONTRADO: 404,
  CONFLITO: 409,
  REGRA: 422,
  BLOQUEADO: 423,
  LIMITE: 429,
  MUITO_GRANDE: 413,
  INDISPONIVEL: 503,
};

function montarProblema(c: Context, status: number, code: string, detail: string, extra?: object): Response {
  const corpo = {
    ...(extra ?? {}),
    type: 'about:blank',
    title: detail,
    status,
    code,
    detail,
    request_id: c.get('requestId'),
  };
  c.header('Content-Type', 'application/problem+json');
  return c.body(JSON.stringify(corpo), status as ContentfulStatusCode);
}

export function responderProblema(c: Context, erro: ErroDeNegocio): Response {
  const espera = erro.tipo === 'LIMITE' ? erro.detalhes?.segundosRestantes : undefined;
  if (typeof espera === 'number') c.header('Retry-After', String(espera));
  return montarProblema(c, STATUS_POR_TIPO[erro.tipo], erro.code, erro.mensagem, erro.detalhes);
}

export function responderProblemaHttp(c: Context, status: number): Response {
  if (status === 400) return montarProblema(c, 400, 'ENTRADA_INVALIDA', 'Dados inválidos.');
  if (status === 413)
    return montarProblema(c, 413, 'CORPO_MUITO_GRANDE', 'Corpo da requisição muito grande.');
  return montarProblema(c, status, 'REQUISICAO_INVALIDA', 'Requisição inválida.');
}

export function responderErroInterno(c: Context): Response {
  return montarProblema(c, 500, 'ERRO_INTERNO', 'Erro inesperado. Tente de novo.');
}

// biome-ignore lint/suspicious/noExplicitAny: o gancho precisa aceitar qualquer esquema/alvo do zValidator
export const ganchoValidacao: Hook<any, any, any, any> = (resultado, c) => {
  if (resultado.success) return;
  const erros = (resultado.error as z.ZodError).issues.map((i) => ({
    campo: i.path.map(String).join('.'),
    mensagem: i.message,
  }));
  return responderProblema(
    c,
    new ErroDeNegocio('VALIDACAO', 'ENTRADA_INVALIDA', 'Dados inválidos.', { erros }),
  );
};
