import { describe, expect, test } from 'bun:test';
import { screen } from '@testing-library/react';
import { criarFetchFalso, renderizarComApp, sessaoDto } from '../../../test/utilitarios';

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
});
