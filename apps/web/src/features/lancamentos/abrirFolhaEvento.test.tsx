import { describe, expect, test } from 'bun:test';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { criarFetchFalso, renderizarComApp, respostaJson, sessaoDto } from '../../../test/utilitarios';
import { ProvedorFolhaLancamento, useFolhaLancamento } from '../../app/provedores';
import { C6, CONTA, PREFS } from './testes-lancamentos';

function BotaoComEvento() {
  const { abrir } = useFolhaLancamento();
  // Passa o evento de clique cru, como um `onClick={abrir}` faria.
  return (
    <button type="button" onClick={(e) => (abrir as (x: unknown) => void)(e)}>
      Abrir direto
    </button>
  );
}

describe('abrir da folha S-05', () => {
  test('recebendo o evento de clique, abre o lançamento rápido (não o de item de fatura)', async () => {
    const f = criarFetchFalso({
      'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [CONTA, C6] }),
      'GET /api/v1/responsaveis': () =>
        respostaJson(200, { itens: [{ id: 1, nome: 'Eu', titular: true, ativo: true }] }),
      'GET /api/v1/categorias': () => respostaJson(200, { itens: [] }),
    });
    const { queryClient } = renderizarComApp(
      <ProvedorFolhaLancamento>
        <BotaoComEvento />
      </ProvedorFolhaLancamento>,
      { fetch: f.fetch, sessaoInicial: sessaoDto('USER') },
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Abrir direto' }));
    });
    expect(await screen.findByRole('heading', { name: 'Novo lançamento' })).toBeTruthy();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  });
});
