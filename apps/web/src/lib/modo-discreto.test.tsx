import { afterEach, describe, expect, test } from 'bun:test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BotaoModoDiscreto } from '../components/BotaoModoDiscreto';
import { Valor } from '../components/Valor';
import { CHAVE_MODO_DISCRETO, ProvedorModoDiscreto, useFormatarBRL, VALOR_OCULTO } from './modo-discreto';

function Texto({ centavos }: { centavos: number }) {
  const brl = useFormatarBRL();
  return <p data-testid="texto">{`Gasto de ${brl(centavos)} no mês`}</p>;
}

function Tela() {
  return (
    <ProvedorModoDiscreto>
      <BotaoModoDiscreto />
      <Valor centavos={123456} />
      <Texto centavos={78900} />
    </ProvedorModoDiscreto>
  );
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('modo discreto (T2-O1 #4)', () => {
  test('CA-13: ligado, nenhum valor aparece no DOM (nem em texto composto) e o leitor de tela ouve "valor oculto"', () => {
    const { container } = render(<Tela />);
    expect(container.textContent).toContain('1.234,56');
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar valores' }));
    expect(container.textContent).not.toMatch(/\d[\d.]*,\d{2}/);
    expect(screen.getByTestId('texto').textContent).toBe(`Gasto de ${VALOR_OCULTO} no mês`);
    expect(screen.getByText('valor oculto')).toBeTruthy();
    const visivel = container.querySelector('span[aria-hidden="true"]');
    expect(visivel?.textContent).toBe(VALOR_OCULTO);
    expect(screen.getByRole('button', { name: 'Mostrar valores' }).getAttribute('aria-pressed')).toBe('true');
  });

  test('CA-14: a escolha persiste ao recarregar; desligar devolve os valores', () => {
    const primeira = render(<Tela />);
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar valores' }));
    expect(window.localStorage.getItem(CHAVE_MODO_DISCRETO)).toBe('1');
    primeira.unmount();
    const { container } = render(<Tela />);
    expect(container.textContent).not.toMatch(/\d[\d.]*,\d{2}/);
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar valores' }));
    expect(container.textContent).toContain('1.234,56');
    expect(window.localStorage.getItem(CHAVE_MODO_DISCRETO)).toBe('0');
  });

  test('sem provedor (testes isolados) os valores aparecem normalmente', () => {
    const { container } = render(<Valor centavos={500} />);
    expect(container.textContent).toContain('5,00');
  });
});
