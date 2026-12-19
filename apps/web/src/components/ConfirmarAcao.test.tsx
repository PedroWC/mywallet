import { describe, expect, test } from 'bun:test';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ErroApi } from '../lib/api';
import { ConfirmarAcao } from './ConfirmarAcao';

const montar = (
  onConfirmar: (
    s: boolean,
  ) => Promise<undefined | { segundoPasso: { texto: string; rotuloConfirmar: string } }>,
) => {
  let cancelou = 0;
  render(
    <ConfirmarAcao
      texto="Excluir?"
      rotuloConfirmar="Excluir"
      rotuloCancelar="Cancelar"
      impacto="Não dá para desfazer."
      onConfirmar={onConfirmar}
      onCancelar={() => {
        cancelou += 1;
      }}
    />,
  );
  return { cancelou: () => cancelou };
};

describe('ConfirmarAcao (C-03)', () => {
  test('foco inicial no cancelar e Escape cancela', () => {
    const m = montar(async () => undefined);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByText('Não dá para desfazer.')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Cancelar' }), { key: 'Escape' });
    expect(m.cancelou()).toBe(1);
  });

  test('falha vira erro inline e permite tentar de novo', async () => {
    let n = 0;
    montar(async () => {
      n += 1;
      if (n === 1) throw new ErroApi(500, 'ERRO', 'Falhou.');
      return undefined;
    });
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByText(/Algo deu errado|Falhou/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(n).toBe(2));
  });

  test('segundo passo troca o texto e o rótulo e reenvia com segundoPasso verdadeiro', async () => {
    const chamadas: boolean[] = [];
    montar(async (segundo) => {
      chamadas.push(segundo);
      return segundo
        ? undefined
        : { segundoPasso: { texto: 'Está conferido.', rotuloConfirmar: 'Excluir mesmo assim' } };
    });
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByText('Está conferido.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Excluir mesmo assim' }));
    await waitFor(() => expect(chamadas).toEqual([false, true]));
  });
});
