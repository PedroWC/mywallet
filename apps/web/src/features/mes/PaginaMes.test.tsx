import { describe, expect, test } from 'bun:test';
import { act, fireEvent, screen } from '@testing-library/react';
import { abrirApp, ocioso } from '../lancamentos/testes-lancamentos';

describe('PaginaMes (S-04)', () => {
  test('atalhos: Ver lançamentos e Novo lançamento', async () => {
    abrirApp('/mes');
    const link = await screen.findByRole('link', { name: 'Ver lançamentos' });
    expect(link.getAttribute('href')).toBe('/lancamentos');
    const botoes = screen.getAllByRole('button', { name: 'Novo lançamento' });
    const principal = botoes.find((b) => b.closest('main')) as HTMLElement;
    await act(async () => {
      fireEvent.click(principal);
      await import('../lancamentos/FolhaLancamento');
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(await screen.findByRole('dialog', { name: 'Novo lançamento' })).toBeTruthy();
    await ocioso();
  });
});
