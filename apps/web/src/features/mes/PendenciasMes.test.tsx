import { describe, expect, test } from 'bun:test';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PendenciasMes } from './PendenciasMes';

const abrir = (n: number, semCategoria = 0) =>
  render(
    <MemoryRouter>
      <PendenciasMes semCategoria={semCategoria} novidadesDeFixo={n} />
    </MemoryRouter>,
  );

describe('T2-O2 CA-15: novidades de fixo nas pendências do mês (#5)', () => {
  test('mostra a contagem e leva para os fixos', () => {
    abrir(2);
    const link = screen.getByRole('link', { name: /2 novidades nos fixos/ });
    expect(link.getAttribute('href')).toBe('/mais/fixos');
  });

  test('uma novidade usa o singular; nenhuma pendência some com o grupo', () => {
    const { container, unmount } = abrir(1);
    expect(screen.getByText('1 novidade nos fixos')).toBeTruthy();
    unmount();
    const vazio = abrir(0);
    expect(vazio.container.textContent).toBe('');
    expect(container).toBeTruthy();
  });
});
