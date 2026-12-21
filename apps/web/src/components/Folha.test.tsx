import { describe, expect, mock, test } from 'bun:test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { Folha } from './Folha';

function Exemplo({ onFechar = () => {} }: { onFechar?(): void }) {
  const [aberta, setAberta] = useState(false);
  return (
    <div>
      <nav aria-label="Navegação">
        <a href="/fora">Fora</a>
      </nav>
      <main>
        <button type="button" onClick={() => setAberta(true)}>
          Abrir
        </button>
        {aberta && (
          <Folha
            titulo="Novo meio"
            onFechar={() => {
              setAberta(false);
              onFechar();
            }}
            rodape={
              <button type="button" onClick={() => setAberta(false)}>
                Salvar
              </button>
            }
          >
            <label>
              Nome
              <input />
            </label>
            <label>
              Fechamento
              <input />
            </label>
          </Folha>
        )}
      </main>
    </div>
  );
}

function abrir() {
  const r = render(<Exemplo />);
  const botao = screen.getByRole('button', { name: 'Abrir' });
  botao.focus();
  fireEvent.click(botao);
  return { ...r, botao };
}

describe('Folha (T2-O5 UX-02)', () => {
  test('T2-O5 CA-B01: foco vai ao primeiro campo, Tab circula e Shift+Tab volta', () => {
    abrir();
    const dialogo = screen.getByRole('dialog');
    expect(document.activeElement).toBe(screen.getByLabelText('Nome'));
    const salvar = screen.getByRole('button', { name: 'Salvar' });
    salvar.focus();
    fireEvent.keyDown(dialogo, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fechar' }));
    fireEvent.keyDown(dialogo, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(salvar);
    cleanup();
  });

  test('T2-O5 CA-B01: Escape fecha uma vez e o foco volta a quem abriu', () => {
    const fechou = mock(() => {});
    const r = render(<Exemplo onFechar={fechou} />);
    const botao = screen.getByRole('button', { name: 'Abrir' });
    botao.focus();
    fireEvent.click(botao);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(fechou).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(botao);
    r.unmount();
  });

  test('T2-O5 CA-B02: dialog modal com nome pelo título e fundo inerte, mesmo aberta de dentro do main', () => {
    const { container } = abrir();
    const dialogo = screen.getByRole('dialog', { name: 'Novo meio' });
    expect(dialogo.getAttribute('aria-modal')).toBe('true');
    // O conteúdo do app (onde está o main que abriu a folha) fica inerte; a folha, não.
    expect(container.hasAttribute('inert')).toBe(true);
    expect(dialogo.closest('[inert]')).toBeNull();
    fireEvent.keyDown(dialogo, { key: 'Escape' });
    expect(container.hasAttribute('inert')).toBe(false);
    cleanup();
  });

  test('T2-O5 CA-B03: o rodapé fica fora da área rolável', () => {
    abrir();
    const rolavel = document.querySelector('[data-folha-rolavel]') as HTMLElement;
    const rodape = document.querySelector('[data-folha-rodape]') as HTMLElement;
    expect(rolavel.className).toContain('overflow-y-auto');
    expect(rodape).toBeTruthy();
    expect(rodape.closest('[data-folha-rolavel]')).toBeNull();
    expect(rodape.textContent).toContain('Salvar');
    cleanup();
  });

  test('T2-O5 CA-B04: folha inferior no celular e diálogo centralizado em tela larga (classes responsivas)', () => {
    abrir();
    const dialogo = screen.getByRole('dialog');
    expect(dialogo.parentElement?.className).toContain('items-end');
    expect(dialogo.parentElement?.className).toContain('lg:items-center');
    expect(dialogo.className).toContain('rounded-t-[28px]');
    expect(dialogo.className).toContain('lg:max-w-lg');
    expect(dialogo.className).toContain('lg:rounded-3xl');
    cleanup();
  });

  test('T2-O5: no StrictMode (monta, desmonta e monta) o diálogo continua no documento', () => {
    render(
      <StrictMode>
        <Folha titulo="Teste" onFechar={() => {}}>
          <input aria-label="Nome" />
        </Folha>
      </StrictMode>,
    );
    expect(screen.getByRole('dialog', { name: 'Teste' }).isConnected).toBe(true);
    expect(document.body.contains(screen.getByLabelText('Nome'))).toBe(true);
  });
});
