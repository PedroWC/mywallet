import { describe, expect, test } from 'bun:test';
import { screen } from '@testing-library/react';
import { criarFetchFalso, renderizarComApp, sessaoDto } from '../../../test/utilitarios';
import { TrilhoLateral } from './TrilhoLateral';

// 9a / F1: trilho lateral do computador (docs/spec-layout-desktop.md, ADR-17).
function renderizar(papel: 'ADMIN' | 'USER') {
  return renderizarComApp(<TrilhoLateral />, {
    fetch: criarFetchFalso({}).fetch,
    rota: '/lancamentos',
    sessaoInicial: sessaoDto(papel),
  });
}

describe('TrilhoLateral', () => {
  test('mantém os mesmos destinos e o botão Novo lançamento da barra inferior', () => {
    renderizar('USER');
    const nav = screen.getByRole('navigation', { name: 'Navegação principal' });
    const rotulos = [...nav.querySelectorAll('a, button')].map(
      (el) => el.getAttribute('aria-label') ?? el.textContent,
    );
    expect(rotulos).toEqual(['Novo lançamento', 'Mês', 'Lançamentos', 'Faturas', 'Mais']);
  });

  test('CA-03: perfil USER não vê Admin', () => {
    renderizar('USER');
    expect(screen.queryByRole('link', { name: 'Admin' })).toBeNull();
  });

  test('perfil ADMIN vê Admin, que leva a /mais/admin', () => {
    renderizar('ADMIN');
    expect(screen.getByRole('link', { name: 'Admin' }).getAttribute('href')).toBe('/mais/admin');
  });

  test('marca a rota ativa com aria-current', () => {
    renderizar('USER');
    expect(screen.getByRole('link', { name: 'Lançamentos' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Mês' }).getAttribute('aria-current')).toBeNull();
  });
});
