import { describe, expect, test } from 'bun:test';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, corpoDe, ocioso } from '../lancamentos/testes-lancamentos';
import { conferenciaComItens, itemFatura, lancamentoNaFatura } from './testes-faturas';

const DIVERGENTE = itemFatura({
  id: 2,
  data: '2026-12-09',
  descricao: 'DROGARIA',
  valor: 1250,
  status: 'DIVERGENTE',
  lancamento: lancamentoNaFatura(),
  diferencaValor: 500,
  diferencaDias: 0,
});
const DUPLICADO = itemFatura({ id: 3, descricao: 'UBER', valor: 1000, status: 'DUPLICADO' });
const ROTA_ITEM = (id: number, itens = [DIVERGENTE, DUPLICADO]) => ({
  'GET /api/v1/faturas/9': () => respostaJson(200, conferenciaComItens(itens)),
  [`PATCH /api/v1/faturas/9/itens/${id}`]: () => respostaJson(200, conferenciaComItens(itens)),
});

describe('PaginaItemFatura (S-13)', () => {
  test('mostra o item, o lançamento vinculado e só as ações válidas para o status', async () => {
    abrirApp('/faturas/9/itens/2', ROTA_ITEM(2));
    expect(await screen.findByRole('heading', { name: 'DROGARIA' })).toBeTruthy();
    // T2-O5 CA-M04: "Na fatura" e "No app" lado a lado; o status tem ícone e texto.
    expect(screen.getByRole('heading', { name: 'Na fatura' })).toBeTruthy();
    const noApp = screen.getByRole('heading', { name: 'No app' }).parentElement as HTMLElement;
    expect(noApp.textContent).toContain('Drogaria');
    expect(noApp.textContent).toContain('R$ 7,50');
    expect(screen.getByText('Divergente').textContent).toContain('⚠');
    expect(screen.getByRole('button', { name: 'Ajustar lançamento' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Escolher outro lançamento' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ignorar' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Criar lançamento' })).toBeNull();
    await ocioso();
  });

  test('HU-20 #5: escolher outro lançamento vincula; 409 mostra o alerta', async () => {
    const candidato = {
      ...lancamentoNaFatura({ id: 12, estabelecimento: 'Farmácia', valor: 1250 }),
      diferencaDias: 1,
    };
    let n = 0;
    const f = abrirApp('/faturas/9/itens/2', {
      ...ROTA_ITEM(2),
      'GET /api/v1/faturas/9/itens/2/candidatos': () => respostaJson(200, { itens: [candidato] }),
      'PATCH /api/v1/faturas/9/itens/2': () => {
        n += 1;
        return respostaProblema(
          409,
          'LANCAMENTO_JA_VINCULADO',
          'Este lançamento já está vinculado a outro item.',
        );
      },
    });
    await screen.findByRole('heading', { name: 'DROGARIA' });
    fireEvent.click(screen.getByRole('button', { name: 'Escolher outro lançamento' }));
    const botao = await screen.findByRole('button', { name: 'Farmácia · 09/12 · R$ 12,50' });
    await act(async () => {
      fireEvent.click(botao);
    });
    await ocioso();
    expect(n).toBe(1);
    expect(await corpoDe(f.chamadas.find((c) => c.method === 'PATCH'))).toEqual({
      acao: 'VINCULAR',
      lancamentoId: 12,
    });
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Este lançamento já está vinculado a outro item.',
    );
  });

  test('sem candidatos: mensagem', async () => {
    abrirApp('/faturas/9/itens/2', {
      ...ROTA_ITEM(2),
      'GET /api/v1/faturas/9/itens/2/candidatos': () => respostaJson(200, { itens: [] }),
    });
    await screen.findByRole('heading', { name: 'DROGARIA' });
    fireEvent.click(screen.getByRole('button', { name: 'Escolher outro lançamento' }));
    expect(await screen.findByText('Nenhum lançamento livre deste cartão nesta fatura.')).toBeTruthy();
    await ocioso();
  });

  test('HU-20 #6: duplicado: Cobrança duplicada ignora com a nota', async () => {
    const f = abrirApp('/faturas/9/itens/3', ROTA_ITEM(3));
    await screen.findByRole('heading', { name: 'UBER' });
    expect(screen.getByRole('button', { name: 'Compra repetida válida' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cobrança duplicada' }));
    });
    await ocioso();
    expect(await corpoDe(f.chamadas.find((c) => c.method === 'PATCH'))).toEqual({
      acao: 'IGNORAR',
      nota: 'Cobrança duplicada',
    });
  });

  test('ação concluída volta para a conferência com foco no item', async () => {
    abrirApp('/faturas/9/itens/2', ROTA_ITEM(2));
    await screen.findByRole('heading', { name: 'DROGARIA' });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ajustar lançamento' }));
    });
    expect(await screen.findByRole('heading', { name: /Fatura C6 crédito/ })).toBeTruthy();
    await waitFor(() => expect(document.activeElement?.getAttribute('data-item-fatura')).toBe('2'));
    await ocioso();
  });

  test('422 mostra o detalhe em alerta', async () => {
    abrirApp('/faturas/9/itens/2', {
      ...ROTA_ITEM(2),
      'PATCH /api/v1/faturas/9/itens/2': () =>
        respostaProblema(422, 'ACAO_INVALIDA_PARA_ITEM', 'Esta ação não vale para o item neste estado.'),
    });
    await screen.findByRole('heading', { name: 'DROGARIA' });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ignorar' }));
    });
    expect((await screen.findByRole('alert')).textContent).toContain('Esta ação não vale para o item');
    await ocioso();
  });

  test('item inexistente: mensagem', async () => {
    abrirApp('/faturas/9/itens/99', ROTA_ITEM(2));
    expect(await screen.findByText('Item não encontrado.')).toBeTruthy();
    await ocioso();
  });

  test('ignorado automático não oferece Desfazer; o decidido pelo usuário oferece', async () => {
    const auto = itemFatura({ id: 8, descricao: 'TARIFA', status: 'IGNORADO', decisaoUsuario: false });
    abrirApp('/faturas/9/itens/8', ROTA_ITEM(8, [auto]));
    await screen.findByRole('heading', { name: 'TARIFA' });
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
    await ocioso();
  });

  test('ignorado pelo usuário oferece Desfazer', async () => {
    const decidido = itemFatura({ id: 8, descricao: 'TARIFA', status: 'IGNORADO', decisaoUsuario: true });
    abrirApp('/faturas/9/itens/8', ROTA_ITEM(8, [decidido]));
    expect(await screen.findByRole('button', { name: 'Desfazer' })).toBeTruthy();
    await ocioso();
  });

  test('fatura inexistente (404): mensagem e link para Faturas', async () => {
    abrirApp('/faturas/9/itens/2', {
      'GET /api/v1/faturas/9': () =>
        respostaProblema(404, 'RECURSO_NAO_ENCONTRADO', 'Fatura não encontrada.'),
    });
    expect(await screen.findByText('Fatura não encontrada.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voltar para Faturas' }).getAttribute('href')).toBe('/faturas');
    await ocioso();
  });
});
