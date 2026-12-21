import { describe, expect, test } from 'bun:test';
import { screen } from '@testing-library/react';
import { criarFetchFalso, renderizarComApp, sessaoDto } from '../../../test/utilitarios';

const semRede = criarFetchFalso({}).fetch;

describe('PaginaAdmin (T2-O5 UX-10)', () => {
  test('T2-O5 CA-X01: o ADMIN vê as quatro áreas em lista', async () => {
    renderizarComApp(undefined, { rota: '/mais/admin', fetch: semRede, sessaoInicial: sessaoDto('ADMIN') });
    await screen.findByRole('heading', { name: 'Admin' });
    const destinos = ['usuarios', 'planos', 'convites', 'auditoria'];
    for (const d of destinos) {
      const link = document.querySelector(`a[href="/mais/admin/${d}"]`);
      expect(link).not.toBeNull();
    }
    expect(
      screen.getAllByRole('link', { name: /Mais/ }).some((a) => a.getAttribute('href') === '/mais'),
    ).toBe(true);
  });

  test('T2-O5 CA-X02: quem não é ADMIN continua sendo levado para o Mês', async () => {
    renderizarComApp(undefined, { rota: '/mais/admin', fetch: semRede, sessaoInicial: sessaoDto('USER') });
    expect(await screen.findByRole('heading', { name: 'Mês' })).toBeTruthy();
    expect(document.querySelector('a[href="/mais/admin/usuarios"]')).toBeNull();
  });
});
