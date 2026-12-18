import { describe, expect, test } from 'bun:test';
import { ErroApi } from './api';
import { codigoDoErro, mensagemDoErro } from './erros';
import { textos } from './textos';

const erro = (status: number, code: string, detail: string, requestId: string | null) =>
  new ErroApi(status, code, detail, [], null, requestId);

describe('código do erro 5xx (E-03)', () => {
  test('CA-19: 5xx com request_id acrescenta "Código: <id>" ao texto genérico', () => {
    const e = erro(500, 'ERRO_INTERNO', 'detalhe interno', 'abc-123');
    expect(codigoDoErro(e)).toBe('Código: abc-123');
    expect(mensagemDoErro(e)).toBe(`${textos.estado.erro} Código: abc-123`);
  });

  test('CA-20: 4xx de negócio mostra só o detail, sem código', () => {
    const e = erro(404, 'RECURSO_NAO_ENCONTRADO', 'Não encontrado.', 'abc-123');
    expect(mensagemDoErro(e)).toBe('Não encontrado.');
    expect(codigoDoErro(e)).toBeNull();
  });

  test('CA-21: erro de rede e 5xx sem request_id ficam só com o texto genérico', () => {
    expect(mensagemDoErro(erro(0, 'ERRO_DE_REDE', textos.estado.erro, null))).toBe(textos.estado.erro);
    expect(mensagemDoErro(erro(500, 'ERRO_INTERNO', 'x', null))).toBe(textos.estado.erro);
    expect(codigoDoErro(new Error('x'))).toBeNull();
  });
});
