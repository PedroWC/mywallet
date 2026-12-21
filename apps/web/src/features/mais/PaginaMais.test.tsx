import { describe, expect, test } from 'bun:test';
import { screen } from '@testing-library/react';
import { criarFetchFalso, renderizarComApp, sessaoDto } from '../../../test/utilitarios';
import { PaginaMais } from './PaginaMais';

const fetch = criarFetchFalso({}).fetch;

describe('PaginaMais', () => {
  test('USER não vê Admin', () => {
    renderizarComApp(<PaginaMais />, { fetch, sessaoInicial: sessaoDto('USER') });
    expect(screen.getByRole('link', { name: 'Configurações' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Admin' })).toBeNull();
  });

  test('ADMIN vê Admin e Configurações', () => {
    renderizarComApp(<PaginaMais />, { fetch, sessaoInicial: sessaoDto('ADMIN') });
    expect(screen.getByRole('link', { name: 'Admin' }).getAttribute('href')).toBe('/mais/admin');
    expect(screen.getByRole('link', { name: 'Configurações' })).toBeTruthy();
  });

  test('HU-24: mostra o link Reserva', () => {
    renderizarComApp(<PaginaMais />, { fetch, sessaoInicial: sessaoDto('USER') });
    expect(screen.getByRole('link', { name: 'Reserva' }).getAttribute('href')).toBe('/mais/reserva');
  });

  test('mostra o link Cadastros', () => {
    renderizarComApp(<PaginaMais />, { fetch, sessaoInicial: sessaoDto('USER') });
    expect(screen.getByRole('link', { name: 'Cadastros' }).getAttribute('href')).toBe('/mais/cadastros');
  });

  test('mostra o link Fixos', () => {
    renderizarComApp(<PaginaMais />, { fetch, sessaoInicial: sessaoDto('USER') });
    expect(screen.getByRole('link', { name: 'Fixos' }).getAttribute('href')).toBe('/mais/fixos');
  });

  test('mostra o link Parcelas', () => {
    renderizarComApp(<PaginaMais />, { fetch, sessaoInicial: sessaoDto('USER') });
    expect(screen.getByRole('link', { name: 'Parcelas' }).getAttribute('href')).toBe('/mais/parcelas');
  });

  test('HU-23: mostra o link A receber', () => {
    renderizarComApp(<PaginaMais />, { fetch, sessaoInicial: sessaoDto('USER') });
    expect(screen.getByRole('link', { name: 'A receber' }).getAttribute('href')).toBe('/mais/a-receber');
  });

  test('T2-O5 CA-M01: cada entrada tem ícone próprio e leva à rota atual', () => {
    const { container } = renderizarComApp(<PaginaMais />, { fetch, sessaoInicial: sessaoDto('ADMIN') });
    const icones = [...container.querySelectorAll('a svg')].map((s) => s.innerHTML);
    expect(icones.filter((_, i) => i % 2 === 0)).toHaveLength(
      new Set(icones.filter((_, i) => i % 2 === 0)).size,
    );
    expect(screen.getByRole('link', { name: 'Veículo' }).getAttribute('href')).toBe('/mais/veiculo');
  });
});
