import { describe, expect, test } from 'bun:test';
import { act, screen } from '@testing-library/react';
import {
  criarFetchFalso,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

const semRede = criarFetchFalso({}).fetch;

describe('guardas de rota', () => {
  test('anônimo em /mes vai para /entrar', async () => {
    renderizarComApp(undefined, { rota: '/mes', fetch: semRede, sessaoInicial: null });
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeTruthy();
  });

  test('USER em /mais/admin vai para /mes', async () => {
    renderizarComApp(undefined, { rota: '/mais/admin', fetch: semRede, sessaoInicial: sessaoDto('USER') });
    expect(await screen.findByRole('heading', { name: 'Mês' })).toBeTruthy();
  });

  test('ADMIN em /mais/admin vê a página Admin', async () => {
    renderizarComApp(undefined, { rota: '/mais/admin', fetch: semRede, sessaoInicial: sessaoDto('ADMIN') });
    expect(await screen.findByRole('heading', { name: 'Admin' })).toBeTruthy();
  });

  test('autenticado em /entrar vai para /mes', async () => {
    renderizarComApp(undefined, { rota: '/entrar', fetch: semRede, sessaoInicial: sessaoDto('USER') });
    expect(await screen.findByRole('heading', { name: 'Mês' })).toBeTruthy();
  });

  test('refresh inicial pendente mostra Carregando…', () => {
    const f = criarFetchFalso({ 'POST /api/v1/auth/refresh': () => new Promise<Response>(() => {}) });
    renderizarComApp(undefined, { rota: '/mes', fetch: f.fetch });
    expect(screen.getByText('Carregando…')).toBeTruthy();
  });

  test('RotaPublica leva para o destino gravado por RotaProtegida após autenticar', async () => {
    const f = criarFetchFalso({
      'POST /api/v1/auth/refresh': () => respostaJson(200, sessaoDto('USER', 't2')),
    });
    const { sessao } = renderizarComApp(undefined, { rota: '/faturas', fetch: f.fetch, sessaoInicial: null });
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeTruthy();
    await act(async () => {
      sessao.definir(sessaoDto('USER'));
    });
    expect(await screen.findByRole('heading', { name: 'Faturas' })).toBeTruthy();
  });
});

describe('RotaPublica: destino inválido', () => {
  for (const de of ['//evil.com', 'https://x']) {
    test(`state.de ${de} cai em /mes`, async () => {
      const f = criarFetchFalso({});
      renderizarComApp(undefined, {
        rota: { pathname: '/entrar', state: { de: { pathname: de } } },
        fetch: f.fetch,
        sessaoInicial: sessaoDto('USER'),
      });
      expect(await screen.findByRole('heading', { name: 'Mês' })).toBeTruthy();
    });
  }
});

describe('bootstrap do ProvedorSessao', () => {
  test('chama renovar uma vez; sucesso renderiza a rota privada', async () => {
    const f = criarFetchFalso({
      'POST /api/v1/auth/refresh': () => respostaJson(200, sessaoDto('USER', 't2')),
    });
    renderizarComApp(undefined, { rota: '/mes', fetch: f.fetch });
    expect(await screen.findByRole('heading', { name: 'Mês' })).toBeTruthy();
    expect(f.chamadas.filter((c) => c.url.endsWith('/auth/refresh'))).toHaveLength(1);
  });

  test('falha do refresh leva a /entrar', async () => {
    const f = criarFetchFalso({
      'POST /api/v1/auth/refresh': () => respostaProblema(401, 'SESSAO_INVALIDA', 'x'),
    });
    renderizarComApp(undefined, { rota: '/mes', fetch: f.fetch });
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeTruthy();
    expect(f.chamadas.filter((c) => c.url.endsWith('/auth/refresh'))).toHaveLength(1);
  });
});
