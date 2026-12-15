import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { criarFetchFalso, renderizarComApp, respostaJson, sessaoDto } from '../../../test/utilitarios';
import { useCriarLancamento } from './api';
import { lancamento } from './testes-lancamentos';

function Gatilho() {
  const criar = useCriarLancamento();
  return (
    <button type="button" onClick={() => criar.mutate({ corpo: {} as never, chave: 'k' })}>
      criar
    </button>
  );
}

describe('useInvalidar (lançamentos)', () => {
  test('HU-24/T6: lançamento criado invalida reserva e relatório anual', async () => {
    const f = criarFetchFalso({ 'POST /api/v1/lancamentos': () => respostaJson(201, lancamento()) });
    const { queryClient } = renderizarComApp(<Gatilho />, {
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    queryClient.setQueryData(['reserva'], {});
    queryClient.setQueryData(['relatorio-anual', 2026], {});
    fireEvent.click(screen.getByRole('button', { name: 'criar' }));
    await waitFor(() => expect(queryClient.getQueryState(['reserva'])?.isInvalidated).toBe(true));
    expect(queryClient.getQueryState(['relatorio-anual', 2026])?.isInvalidated).toBe(true);
  });
});
