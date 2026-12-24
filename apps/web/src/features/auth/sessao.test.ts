import { describe, expect, test } from 'bun:test';
import { criarFetchFalso, respostaJson, respostaProblema, sessaoDto } from '../../../test/utilitarios';
import { criarSessao } from './sessao';

describe('sessao.definir', () => {
  test('limpa o cache ao trocar de usuário, mas não ao renovar o mesmo', () => {
    let limpezas = 0;
    const s = criarSessao(
      async () => new Response(null),
      '/api/v1',
      () => limpezas++,
    );
    s.definir(sessaoDto('USER', 'a'));
    expect(limpezas).toBe(0);
    s.definir(sessaoDto('USER', 'b'));
    expect(limpezas).toBe(0);
    const outro = sessaoDto('USER', 'c');
    s.definir({ ...outro, usuario: { ...outro.usuario, id: '2' } });
    expect(limpezas).toBe(1);
  });
});

describe('sessao.renovar', () => {
  test('Cache-Control no-store: 401 e 5xx do refresh e o logout têm o corpo consumido (no-store não deixa a requisição presa)', async () => {
    const respostas: Response[] = [];
    const guardar = (r: Response) => {
      respostas.push(r);
      return r;
    };
    let status = 401;
    const f = criarFetchFalso({
      'POST /api/v1/auth/refresh': () => guardar(respostaProblema(status, 'X', 'x')),
      'POST /api/v1/auth/logout': () => guardar(respostaJson(200, { ok: true })),
    });
    const s = criarSessao(f.fetch);
    expect(await s.renovar()).toBe('invalida');
    status = 503;
    expect(await s.renovar()).toBe('indeterminada');
    await s.sair();
    expect(respostas.map((r) => r.bodyUsed)).toEqual([true, true, true]);
  });

  test('T2-O6 CA-W01: 401 na abertura sem sessão não limpa o cache (a consulta da página pública está em curso)', async () => {
    const f = criarFetchFalso({
      'POST /api/v1/auth/refresh': () => respostaProblema(401, 'SESSAO_INVALIDA', 'x'),
    });
    let limpezas = 0;
    const s = criarSessao(f.fetch, '/api/v1', () => limpezas++);
    expect(await s.renovar()).toBe('invalida');
    expect(s.obter().status).toBe('anonimo');
    expect(limpezas).toBe(0);
    s.definir(sessaoDto('USER'));
    expect(await s.renovar()).toBe('invalida');
    expect(limpezas).toBe(1);
  });

  test('401 no refresh: sessão inválida, vai para anônimo', async () => {
    const f = criarFetchFalso({
      'POST /api/v1/auth/refresh': () => respostaProblema(401, 'SESSAO_INVALIDA', 'x'),
    });
    const s = criarSessao(f.fetch);
    s.definir(sessaoDto('USER'));
    expect(await s.renovar()).toBe('invalida');
    expect(s.obter().status).toBe('anonimo');
  });

  test('429 no refresh com sessão em memória: mantém a sessão (indeterminada)', async () => {
    let limpezas = 0;
    const f = criarFetchFalso({
      'POST /api/v1/auth/refresh': () => respostaProblema(429, 'MUITAS_REQUISICOES', 'x'),
    });
    const s = criarSessao(f.fetch, '/api/v1', () => limpezas++);
    s.definir(sessaoDto('USER', 't1'));
    expect(await s.renovar()).toBe('indeterminada');
    expect(s.obter()).toMatchObject({ status: 'autenticado', accessToken: 't1' });
    expect(limpezas).toBe(0);
  });

  for (const [nome, resposta] of [
    ['5xx', () => respostaProblema(503, 'ERRO_INTERNO', 'x')],
    ['erro de rede', () => Promise.reject(new TypeError('offline'))],
  ] as const) {
    test(`${nome} no bootstrap: estado de erro recuperável, não anônimo`, async () => {
      const f = criarFetchFalso({ 'POST /api/v1/auth/refresh': resposta });
      const s = criarSessao(f.fetch);
      expect(await s.renovar()).toBe('indeterminada');
      expect(s.obter().status).toBe('erro');
    });
  }

  test('nova tentativa a partir do erro, com sucesso, autentica', async () => {
    let falhar = true;
    const f = criarFetchFalso({
      'POST /api/v1/auth/refresh': () =>
        falhar ? Promise.reject(new TypeError('offline')) : respostaJson(200, sessaoDto('USER', 't2')),
    });
    const s = criarSessao(f.fetch);
    await s.renovar();
    falhar = false;
    expect(await s.renovar()).toBe('renovada');
    expect(s.obter()).toMatchObject({ status: 'autenticado', accessToken: 't2' });
  });
});
