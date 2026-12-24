import { describe, expect, spyOn, test } from 'bun:test';
import { criarFetchFalso, respostaJson, respostaProblema, sessaoDto } from '../../test/utilitarios';
import { criarSessao } from '../features/auth/sessao';
import { criarClienteApi, ErroApi } from './api';
import { definirRelatorPadrao } from './relatar-erro';

function montar(rotas: Parameters<typeof criarFetchFalso>[0]) {
  const falso = criarFetchFalso(rotas);
  const sessao = criarSessao(falso.fetch);
  sessao.definir(sessaoDto('USER', 't1'));
  return { ...falso, sessao, api: criarClienteApi(sessao, falso.fetch) };
}

const refresh = (token: string) => () => respostaJson(200, sessaoDto('USER', token));

describe('cliente api', () => {
  test('envia Authorization Bearer', async () => {
    const { api, chamadas } = montar({ 'GET /api/v1/eu': () => respostaJson(200, { ok: 1 }) });
    await api.requisitar('/eu');
    expect(chamadas[0]?.headers.get('Authorization')).toBe('Bearer t1');
  });

  test('401 renova e repete uma vez com o token novo', async () => {
    let n = 0;
    const { api, chamadas } = montar({
      'GET /api/v1/eu': (req) =>
        req.headers.get('Authorization') === 'Bearer t2'
          ? respostaJson(200, { ok: n++ })
          : respostaProblema(401, 'NAO_AUTENTICADO', 'x'),
      'POST /api/v1/auth/refresh': refresh('t2'),
    });
    expect(await api.requisitar('/eu')).toEqual({ ok: 0 });
    expect(chamadas.map((c) => c.headers.get('Authorization'))).toEqual(['Bearer t1', null, 'Bearer t2']);
  });

  test('várias 401 simultâneas disparam um único refresh (single-flight)', async () => {
    const { api, chamadas } = montar({
      'GET /api/v1/eu': (req) =>
        req.headers.get('Authorization') === 'Bearer t2'
          ? respostaJson(200, { ok: true })
          : respostaProblema(401, 'NAO_AUTENTICADO', 'x'),
      'POST /api/v1/auth/refresh': async () => {
        await new Promise((r) => setTimeout(r, 20));
        return respostaJson(200, sessaoDto('USER', 't2'));
      },
    });
    const rs = await Promise.all([api.requisitar('/eu'), api.requisitar('/eu'), api.requisitar('/eu')]);
    expect(rs).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(chamadas.filter((c) => c.url.endsWith('/auth/refresh'))).toHaveLength(1);
  });

  test('refresh recusado limpa a sessão e lança SESSAO_INVALIDA', async () => {
    const { api, sessao } = montar({
      'GET /api/v1/eu': () => respostaProblema(401, 'NAO_AUTENTICADO', 'x'),
      'POST /api/v1/auth/refresh': () => respostaProblema(401, 'SESSAO_INVALIDA', 'x'),
    });
    const erro = (await api.requisitar('/eu').catch((e) => e)) as ErroApi;
    expect(erro).toBeInstanceOf(ErroApi);
    expect(erro.code).toBe('SESSAO_INVALIDA');
    expect(sessao.obter().status).toBe('anonimo');
  });

  test('401 em /auth/login preserva o erro e não dispara refresh', async () => {
    const { api, chamadas, sessao } = montar({
      'POST /api/v1/auth/login': () =>
        respostaProblema(401, 'CREDENCIAIS_INVALIDAS', 'E-mail ou senha inválidos.'),
    });
    const erro = (await api
      .requisitar('/auth/login', { metodo: 'POST', corpo: {} })
      .catch((e) => e)) as ErroApi;
    expect(erro).toMatchObject({ code: 'CREDENCIAIS_INVALIDAS', detail: 'E-mail ou senha inválidos.' });
    expect(chamadas.some((c) => c.url.endsWith('/auth/refresh'))).toBe(false);
    expect(sessao.obter().status).toBe('autenticado');
  });

  test('PUT /auth/senha envia Authorization e, em 401, renova e repete', async () => {
    const { api, chamadas } = montar({
      'PUT /api/v1/auth/senha': (req) =>
        req.headers.get('Authorization') === 'Bearer t2'
          ? respostaJson(204)
          : respostaProblema(401, 'NAO_AUTENTICADO', 'x'),
      'POST /api/v1/auth/refresh': refresh('t2'),
    });
    await api.requisitar('/auth/senha', { metodo: 'PUT', corpo: {} });
    expect(chamadas[0]?.headers.get('Authorization')).toBe('Bearer t1');
    expect(chamadas.filter((c) => c.url.endsWith('/auth/refresh'))).toHaveLength(1);
  });

  test('onda concorrente com refresh falho: um POST, todas SESSAO_INVALIDA, e nova requisição renova de novo', async () => {
    const { api, chamadas, sessao } = montar({
      'GET /api/v1/eu': () => respostaProblema(401, 'NAO_AUTENTICADO', 'x'),
      'POST /api/v1/auth/refresh': async () => {
        await new Promise((r) => setTimeout(r, 10));
        return respostaProblema(401, 'SESSAO_INVALIDA', 'x');
      },
    });
    const rs = await Promise.all([1, 2, 3].map(() => api.requisitar('/eu').catch((e) => e as ErroApi)));
    expect(rs.map((e) => (e as ErroApi).code)).toEqual([
      'SESSAO_INVALIDA',
      'SESSAO_INVALIDA',
      'SESSAO_INVALIDA',
    ]);
    expect(chamadas.filter((c) => c.url.endsWith('/auth/refresh'))).toHaveLength(1);
    expect(sessao.obter().status).toBe('anonimo');
    await api.requisitar('/eu').catch(() => undefined);
    expect(chamadas.filter((c) => c.url.endsWith('/auth/refresh'))).toHaveLength(2);
  });

  test('fetcher que lança de forma síncrona não deixa o refresh preso', async () => {
    let n = 0;
    const sessao = criarSessao((() => {
      n++;
      throw new Error('sync');
    }) as never);
    expect(await sessao.renovar()).toBe('indeterminada');
    expect(await sessao.renovar()).toBe('indeterminada');
    expect(n).toBe(2);
  });

  test('limpar e sair acionam o callback de limpeza do cache', async () => {
    let limpezas = 0;
    const falso = criarFetchFalso({ 'POST /api/v1/auth/logout': () => respostaJson(204) });
    const sessao = criarSessao(falso.fetch, '/api/v1', () => limpezas++);
    sessao.definir(sessaoDto('USER'));
    sessao.limpar();
    sessao.definir(sessaoDto('USER'));
    await sessao.sair();
    expect(limpezas).toBe(2);
  });

  test('refresh indeterminado (503) não derruba a sessão e vira erro genérico', async () => {
    const { api, sessao } = montar({
      'GET /api/v1/eu': () => respostaProblema(401, 'NAO_AUTENTICADO', 'x'),
      'POST /api/v1/auth/refresh': () => respostaProblema(503, 'ERRO_INTERNO', 'x'),
    });
    const erro = (await api.requisitar('/eu').catch((e) => e)) as ErroApi;
    expect(erro).toMatchObject({ status: 0, code: 'ERRO_DE_REDE' });
    expect(sessao.obter().status).toBe('autenticado');
  });

  test('problem+json vira ErroApi', async () => {
    const { api } = montar({
      'POST /api/v1/x': () => respostaProblema(409, 'EMAIL_JA_CADASTRADO', 'E-mail já cadastrado.'),
    });
    const erro = await api.requisitar('/x', { metodo: 'POST', corpo: { a: 1 } }).catch((e) => e);
    expect(erro).toMatchObject({ status: 409, code: 'EMAIL_JA_CADASTRADO', detail: 'E-mail já cadastrado.' });
  });

  test('FormData vai direto no body, sem Content-Type JSON', async () => {
    const { api, chamadas } = montar({ 'POST /api/v1/x': () => respostaJson(200, { ok: 1 }) });
    const form = new FormData();
    form.append('arquivo', new File(['abc'], 'a.xlsx'));
    await api.requisitar('/x', { metodo: 'POST', corpo: form });
    expect(chamadas[0]?.headers.get('Content-Type')).toContain('multipart/form-data; boundary=');
    expect((await chamadas[0]?.clone().formData())?.get('arquivo')).toBeInstanceOf(File);
  });

  test('204 devolve undefined', async () => {
    const { api } = montar({ 'DELETE /api/v1/x': () => respostaJson(204) });
    expect(await api.requisitar('/x', { metodo: 'DELETE' })).toBeUndefined();
  });

  test('falha de rede vira ERRO_DE_REDE', async () => {
    const sessao = criarSessao(fetch);
    const api = criarClienteApi(sessao, () => Promise.reject(new TypeError('boom')));
    const erro = await api.requisitar('/x', { autenticado: false }).catch((e) => e);
    expect(erro).toMatchObject({ status: 0, code: 'ERRO_DE_REDE', detail: 'Algo deu errado.' });
  });
});

describe('ADR-09: token só em memória', () => {
  test('nada vai a localStorage, sessionStorage ou cookie', async () => {
    const ls = spyOn(localStorage, 'setItem');
    const ss = spyOn(sessionStorage, 'setItem');
    const falso = criarFetchFalso({ 'POST /api/v1/auth/refresh': refresh('segredo-t9') });
    const sessao = criarSessao(falso.fetch);
    sessao.definir(sessaoDto('USER', 'segredo-t9'));
    await sessao.renovar();
    expect(ls).not.toHaveBeenCalled();
    expect(ss).not.toHaveBeenCalled();
    expect(document.cookie).not.toContain('segredo-t9');
    expect(JSON.stringify({ ...localStorage })).not.toContain('segredo-t9');
  });

  describe('baixar', () => {
    const arquivo = () =>
      new Response('{"a":1}', {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Content-Disposition': 'attachment; filename="extrato-meus-dados-2026-12-15.json"',
        },
      });

    test('devolve o blob e o nome do Content-Disposition', async () => {
      const { api, chamadas } = montar({ 'GET /api/v1/eu/exportacao': () => arquivo() });
      const r = await api.baixar('/eu/exportacao');
      expect(r.nomeArquivo).toBe('extrato-meus-dados-2026-12-15.json');
      expect(await r.blob.text()).toBe('{"a":1}');
      expect(chamadas[0]?.headers.get('Authorization')).toBe('Bearer t1');
    });

    test('sem cabeçalho ou com caminho no nome: null ou só o nome-base', async () => {
      const a = montar({ 'GET /api/v1/x': () => new Response('x') });
      expect((await a.api.baixar('/x')).nomeArquivo).toBeNull();
      const b = montar({
        'GET /api/v1/x': () =>
          new Response('x', {
            headers: { 'Content-Disposition': 'attachment; filename="../../etc/passwd"' },
          }),
      });
      expect((await b.api.baixar('/x')).nomeArquivo).toBe('passwd');
    });

    test('401 renova o token e repete uma vez', async () => {
      const { api, chamadas } = montar({
        'GET /api/v1/eu/exportacao': (req) =>
          req.headers.get('Authorization') === 'Bearer t2'
            ? arquivo()
            : respostaProblema(401, 'NAO_AUTENTICADO', 'x'),
        'POST /api/v1/auth/refresh': refresh('t2'),
      });
      expect((await api.baixar('/eu/exportacao')).nomeArquivo).toBe('extrato-meus-dados-2026-12-15.json');
      expect(chamadas.filter((c) => c.url.endsWith('/eu/exportacao'))).toHaveLength(2);
    });

    test('filename* tem prioridade; DEL é filtrado; nome é limitado', async () => {
      const cab = (v: string) => ({
        'GET /api/v1/x': () => new Response('x', { headers: { 'Content-Disposition': v } }),
      });
      const a = montar(cab(`attachment; filename="velho.json"; filename*=UTF-8''dados%20novos.json`));
      expect((await a.api.baixar('/x')).nomeArquivo).toBe('dados novos.json');
      const b = montar(cab('attachment; filename="a\u007fb.json"'));
      expect((await b.api.baixar('/x')).nomeArquivo).toBe('ab.json');
      const c = montar(cab(`attachment; filename="${'z'.repeat(300)}"`));
      expect((await c.api.baixar('/x')).nomeArquivo?.length).toBe(120);
    });

    test('não envia Accept: application/json', async () => {
      const { api, chamadas } = montar({ 'GET /api/v1/x': () => new Response('x') });
      await api.baixar('/x');
      expect(chamadas[0]?.headers.get('Accept')).not.toBe('application/json');
    });

    test('erro de rede vira ERRO_DE_REDE', async () => {
      const { api } = montar({
        'GET /api/v1/x': () => {
          throw new TypeError('rede');
        },
      });
      expect(((await api.baixar('/x').catch((e) => e)) as ErroApi).code).toBe('ERRO_DE_REDE');
    });

    test('refresh recusado lança SESSAO_INVALIDA', async () => {
      const { api } = montar({
        'GET /api/v1/x': () => respostaProblema(401, 'NAO_AUTENTICADO', 'x'),
        'POST /api/v1/auth/refresh': () => respostaProblema(401, 'SESSAO_INVALIDA', 'x'),
      });
      expect(((await api.baixar('/x').catch((e) => e)) as ErroApi).code).toBe('SESSAO_INVALIDA');
    });

    test('429 sem problem+json vira ERRO_DESCONHECIDO com status 429', async () => {
      const { api } = montar({ 'GET /api/v1/x': () => new Response('Too Many', { status: 429 }) });
      const erro = (await api.baixar('/x').catch((e) => e)) as ErroApi;
      expect(erro.status).toBe(429);
      expect(erro.code).toBe('ERRO_DESCONHECIDO');
    });

    test('429 vira ErroApi', async () => {
      const { api } = montar({
        'GET /api/v1/eu/exportacao': () => respostaProblema(429, 'LIMITE_EXCEDIDO', 'x'),
      });
      const erro = (await api.baixar('/eu/exportacao').catch((e) => e)) as ErroApi;
      expect(erro).toBeInstanceOf(ErroApi);
      expect(erro.status).toBe(429);
    });
  });
});

describe('request_id do erro (E-03)', () => {
  const capturar = async (p: Promise<unknown>) =>
    (await p.then(
      () => null,
      (e: unknown) => e,
    )) as ErroApi;

  test('CA-19: vem do corpo problem+json', async () => {
    const { api } = montar({
      'GET /api/v1/x': () => respostaProblema(500, 'ERRO_INTERNO', 'x', { request_id: 'abc-123' }),
    });
    const e = await capturar(api.requisitar('/x'));
    expect(e).toBeInstanceOf(ErroApi);
    expect(e.requestId).toBe('abc-123');
  });

  test('CA-19: sem corpo JSON, vem do cabeçalho X-Request-Id', async () => {
    const { api } = montar({
      'GET /api/v1/x': () => new Response('<html>', { status: 502, headers: { 'X-Request-Id': 'xyz-9' } }),
    });
    const e = await capturar(api.requisitar('/x'));
    expect(e.code).toBe('ERRO_DESCONHECIDO');
    expect(e.requestId).toBe('xyz-9');
  });

  test('sem corpo nem cabeçalho, requestId é null', async () => {
    const { api } = montar({ 'GET /api/v1/x': () => new Response('x', { status: 502 }) });
    expect((await capturar(api.requisitar('/x'))).requestId).toBeNull();
  });
});

describe('relato de 5xx ao servidor (M-14)', () => {
  test('CA-33: 5xx relata origem api com status e request_id, sem o corpo da resposta', async () => {
    const relatos: unknown[] = [];
    definirRelatorPadrao({ relatar: (e) => void relatos.push(e), reenviarPendentes: async () => {} });
    try {
      const { api } = montar({
        'GET /api/v1/x': () =>
          respostaProblema(500, 'ERRO_INTERNO', 'detalhe sigiloso', { request_id: 'abc-1' }),
        'GET /api/v1/y': () => respostaProblema(404, 'NAO_ENCONTRADO', 'x'),
      });
      await api.requisitar('/x').catch(() => {});
      await api.requisitar('/y').catch(() => {});
      expect(relatos).toEqual([
        { origem: 'api', mensagem: 'API 500 ERRO_INTERNO', requestId: 'abc-1', statusHttp: 500 },
      ]);
    } finally {
      definirRelatorPadrao(null);
    }
  });
});
