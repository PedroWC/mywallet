import { afterEach, expect, jest, test } from 'bun:test';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ProvedorAvisos, useAvisos } from './Avisos';

afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

function Tela() {
  const { anunciar } = useAvisos();
  return (
    <button
      type="button"
      onClick={() => anunciar('Excluído.', { acao: { rotulo: 'Desfazer', aoClicar: () => {} } })}
    >
      Excluir
    </button>
  );
}

test('C-01 CA-09 (WCAG 2.2.1): o aviso com "Desfazer" dura 8 s, e o prazo para enquanto ele tem o foco', () => {
  jest.useFakeTimers();
  render(
    <ProvedorAvisos>
      <Tela />
    </ProvedorAvisos>,
  );
  const passar = (ms: number) => act(() => void jest.advanceTimersByTime(ms));
  const desfazer = () => screen.queryByRole('button', { name: 'Desfazer' });
  fireEvent.click(screen.getByText('Excluir'));
  passar(7_900);
  expect(desfazer()).not.toBeNull();
  fireEvent.focus(desfazer() as HTMLElement);
  passar(60_000);
  expect(desfazer()).not.toBeNull();
  fireEvent.blur(desfazer() as HTMLElement);
  passar(7_900);
  expect(desfazer()).not.toBeNull();
  passar(200);
  expect(desfazer()).toBeNull();
});
