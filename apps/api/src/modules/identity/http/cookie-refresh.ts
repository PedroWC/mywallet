import { getCookie, setCookie } from 'hono/cookie';
import type { ContextoHttp } from './contexto-http';

export const NOME_COOKIE_REFRESH = 'extrato_refresh';

const OPCOES = { httpOnly: true, secure: true, sameSite: 'Strict', path: '/api/v1/auth' } as const;

/** 30 dias, renovado a cada rotação (sessão deslizante). */
export function gravarCookieRefresh(c: ContextoHttp, valor: string): void {
  setCookie(c, NOME_COOKIE_REFRESH, valor, { ...OPCOES, maxAge: 2_592_000 });
}

export function limparCookieRefresh(c: ContextoHttp): void {
  setCookie(c, NOME_COOKIE_REFRESH, '', { ...OPCOES, maxAge: 0 });
}

export function lerCookieRefresh(c: ContextoHttp): string | null {
  return getCookie(c, NOME_COOKIE_REFRESH) || null;
}
