import { describe, expect, test } from 'bun:test';
import { ErroApi } from '../lib/api';
import { criarQueryClient, repetirConsulta, STALE_TIME_PADRAO_MS } from './cliente-query';

const http = (status: number) => new ErroApi(status, 'X', 'x');

describe('política de consultas do cliente (M-08)', () => {
  test('CA-27: não repete 4xx (404, 403, 422)', () => {
    for (const status of [404, 403, 422, 400, 429]) expect(repetirConsulta(0, http(status))).toBe(false);
  });

  test('CA-27: 5xx repete uma única vez', () => {
    for (const status of [500, 503]) {
      expect(repetirConsulta(0, http(status))).toBe(true);
      expect(repetirConsulta(1, http(status))).toBe(false);
    }
  });

  test('CA-27: falha de rede (status 0) e erro desconhecido repetem uma vez', () => {
    expect(repetirConsulta(0, new ErroApi(0, 'ERRO_DE_REDE', 'x'))).toBe(true);
    expect(repetirConsulta(1, new ErroApi(0, 'ERRO_DE_REDE', 'x'))).toBe(false);
    expect(repetirConsulta(0, new TypeError('x'))).toBe(true);
  });

  test('CA-28: o QueryClient padrão considera o dado fresco por 30 s', () => {
    expect(STALE_TIME_PADRAO_MS).toBe(30_000);
    const queries = criarQueryClient().getDefaultOptions().queries;
    expect(queries?.staleTime).toBe(30_000);
    expect(queries?.retry).toBe(repetirConsulta);
  });
});
