import { describe, expect, test } from 'bun:test';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BarraInferior } from './BarraInferior';

describe('BarraInferior', () => {
  function renderizar() {
    return render(
      <MemoryRouter initialEntries={['/faturas']}>
        <BarraInferior />
      </MemoryRouter>,
    );
  }

  test('tem 4 links e 1 botão, na ordem esperada', () => {
    renderizar();
    const nav = screen.getByRole('navigation', { name: 'Navegação principal' });
    expect(screen.getAllByRole('link')).toHaveLength(4);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    const rotulos = [...nav.querySelectorAll('a, button')].map(
      (el) => el.getAttribute('aria-label') ?? el.textContent,
    );
    expect(rotulos).toEqual(['Mês', 'Lançamentos', 'Novo lançamento', 'Faturas', 'Mais']);
    expect(screen.getByRole('button', { name: 'Novo lançamento' })).toBeTruthy();
  });

  test('marca a rota ativa com aria-current', () => {
    renderizar();
    expect(screen.getByRole('link', { name: 'Faturas' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Mês' }).getAttribute('aria-current')).toBeNull();
  });

  test('S-04: barra mantém as quatro abas, o botão Novo lançamento e aria-current na aba ativa', () => {
    renderizar();
    for (const nome of ['Mês', 'Lançamentos', 'Faturas', 'Mais']) {
      expect(screen.getByRole('link', { name: nome })).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: 'Novo lançamento' })).toBeTruthy();
    expect(screen.getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page')).toHaveLength(
      1,
    );
  });
});
