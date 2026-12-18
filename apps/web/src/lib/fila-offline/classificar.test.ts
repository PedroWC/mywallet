import { describe, expect, test } from 'bun:test';
import { ErroApi } from '../api';
import { classificar } from './classificar';

describe('classificar a resposta do envio (RF-LAN-13, HU-28, HU-29)', () => {
  test('erro de rede (status 0) → REPETIR', () => {
    expect(classificar(new ErroApi(0, 'ERRO_DE_REDE', 'x'))).toEqual({ tipo: 'REPETIR' });
  });
  test('429 e 5xx → REPETIR', () => {
    expect(classificar(new ErroApi(429, 'MUITAS_REQUISICOES', 'x')).tipo).toBe('REPETIR');
    expect(classificar(new ErroApi(503, 'INDISPONIVEL', 'x')).tipo).toBe('REPETIR');
  });
  test('401 SESSAO_INVALIDA → PAUSAR_SESSAO', () => {
    expect(classificar(new ErroApi(401, 'SESSAO_INVALIDA', 'x'))).toEqual({ tipo: 'PAUSAR_SESSAO' });
  });
  test('CA-07: 409 POSSIVEL_DUPLICIDADE → ATENCAO com duplicidade', () => {
    expect(classificar(new ErroApi(409, 'POSSIVEL_DUPLICIDADE', 'Já existe um lançamento igual.'))).toEqual({
      tipo: 'ATENCAO',
      motivo: 'Já existe um lançamento igual.',
      duplicidade: true,
    });
  });
  test('CA-08: 422, 404 e 409 de idempotência → ATENCAO com a mensagem do servidor', () => {
    expect(classificar(new ErroApi(422, 'VALIDACAO', 'Meio inativo.'))).toEqual({
      tipo: 'ATENCAO',
      motivo: 'Meio inativo.',
      duplicidade: false,
    });
    expect(classificar(new ErroApi(404, 'RECURSO_NAO_ENCONTRADO', 'Sumiu.')).tipo).toBe('ATENCAO');
    expect(classificar(new ErroApi(409, 'IDEMPOTENCIA_CONFLITO', 'x')).tipo).toBe('ATENCAO');
  });
  test('qualquer 401 pausa a sessão e 408 repete', () => {
    expect(classificar(new ErroApi(401, 'NAO_AUTORIZADO', 'x'))).toEqual({ tipo: 'PAUSAR_SESSAO' });
    expect(classificar(new ErroApi(408, 'TIMEOUT', 'x'))).toEqual({ tipo: 'REPETIR' });
  });
  test('erro desconhecido (não ErroApi) → REPETIR', () => {
    expect(classificar(new TypeError('boom'))).toEqual({ tipo: 'REPETIR' });
  });
});
