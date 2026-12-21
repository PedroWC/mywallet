import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BotaoTema } from '../components/BotaoTema';
import { CHAVE_TEMA, ProvedorTema } from './tema';

function Tela() {
  return (
    <ProvedorTema>
      <BotaoTema />
    </ProvedorTema>
  );
}

beforeEach(() => {
  document.head.innerHTML = '<meta name="theme-color" content="#FBF8F3">';
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-tema');
});

describe('tema claro/escuro (hotfix)', () => {
  test('sem escolha salva o tema segue o sistema (automático), sem forçar atributo', () => {
    render(<Tela />);
    expect(document.documentElement.hasAttribute('data-tema')).toBe(false);
    expect(screen.getByRole('button', { name: 'Tema: automático' })).toBeTruthy();
  });

  test('cada toque percorre automático → claro → escuro → automático e aplica data-tema', () => {
    render(<Tela />);
    fireEvent.click(screen.getByRole('button', { name: 'Tema: automático' }));
    expect(document.documentElement.getAttribute('data-tema')).toBe('claro');
    fireEvent.click(screen.getByRole('button', { name: 'Tema: claro' }));
    expect(document.documentElement.getAttribute('data-tema')).toBe('escuro');
    fireEvent.click(screen.getByRole('button', { name: 'Tema: escuro' }));
    expect(document.documentElement.hasAttribute('data-tema')).toBe(false);
    expect(screen.getByRole('button', { name: 'Tema: automático' })).toBeTruthy();
  });

  test('a escolha persiste no aparelho e é lida ao recarregar', () => {
    const primeira = render(<Tela />);
    fireEvent.click(screen.getByRole('button', { name: 'Tema: automático' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tema: claro' }));
    expect(window.localStorage.getItem(CHAVE_TEMA)).toBe('escuro');
    primeira.unmount();
    render(<Tela />);
    expect(document.documentElement.getAttribute('data-tema')).toBe('escuro');
    expect(screen.getByRole('button', { name: 'Tema: escuro' })).toBeTruthy();
  });

  test('valor inválido salvo é ignorado (automático)', () => {
    window.localStorage.setItem(CHAVE_TEMA, 'roxo');
    render(<Tela />);
    expect(screen.getByRole('button', { name: 'Tema: automático' })).toBeTruthy();
  });

  test('a cor da barra do navegador (theme-color) acompanha a escolha forçada', () => {
    render(<Tela />);
    const meta = () => document.querySelector('meta[name="theme-color"]')?.getAttribute('content');
    fireEvent.click(screen.getByRole('button', { name: 'Tema: automático' }));
    expect(meta()).toBe('#FBF8F3');
    fireEvent.click(screen.getByRole('button', { name: 'Tema: claro' }));
    expect(meta()).toBe('#111214');
  });
});
