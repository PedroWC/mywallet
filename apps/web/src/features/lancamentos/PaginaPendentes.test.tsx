import { describe, expect, test } from 'bun:test';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, corpoDe, lancamento, listagens, ocioso, pagina } from './testes-lancamentos';

describe('PaginaPendentes (RF-LAN-14)', () => {
  test('RF-LAN-14/RN-LAN-06: lista sem competência, classifica e remove o item', async () => {
    let classificado = false;
    const f = abrirApp('/lancamentos/pendentes', {
      'GET /api/v1/lancamentos': () => respostaJson(200, pagina(classificado ? [] : [lancamento()])),
      'PUT /api/v1/lancamentos/7/categoria': () => {
        classificado = true;
        return respostaJson(
          200,
          lancamento({ categoria: { id: 7, nome: 'Mercado', grupoOrcamento: 'NECESSIDADES' } }),
        );
      },
    });
    expect(await screen.findByRole('heading', { name: 'Pendentes de classificação' })).toBeTruthy();
    expect(await screen.findByText('07/12/2026 · Comper · R$ 45,90')).toBeTruthy();
    expect(listagens(f)[0]?.toString()).toBe('semCategoria=true&pagina=1&tamanho=50');
    expect(listagens(f)[0]?.has('competencia')).toBe(false);

    fireEvent.change(screen.getByLabelText('Categoria de Comper'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Classificar' }));
    expect((await screen.findByRole('status')).textContent).toContain('Lançamento classificado.');
    await waitFor(() => expect(screen.queryByLabelText('Categoria de Comper')).toBeNull());
    const put = f.chamadas.find((c) => c.method === 'PUT') as Request;
    expect(await corpoDe(put)).toEqual({ categoriaId: 7 });
    expect(await screen.findByText('Nenhum lançamento sem categoria.')).toBeTruthy();
    await ocioso();
  });

  test('Classificar sem escolher categoria não chama a API', async () => {
    const f = abrirApp('/lancamentos/pendentes', {
      'GET /api/v1/lancamentos': () => respostaJson(200, pagina([lancamento()])),
    });
    await screen.findByText('07/12/2026 · Comper · R$ 45,90');
    expect((screen.getByRole('button', { name: 'Classificar' }) as HTMLButtonElement).disabled).toBe(true);
    expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(false);
    await ocioso();
  });

  test('vazio mostra a mensagem', async () => {
    abrirApp('/lancamentos/pendentes', { 'GET /api/v1/lancamentos': () => respostaJson(200, pagina([])) });
    expect(await screen.findByText('Nenhum lançamento sem categoria.')).toBeTruthy();
    await ocioso();
  });

  test('erro mostra mensagem e Tentar de novo', async () => {
    abrirApp('/lancamentos/pendentes', {
      'GET /api/v1/lancamentos': () => respostaJson(500, { code: 'x' }),
    });
    expect(await screen.findByText('Algo deu errado.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    await ocioso();
  });

  test('falha ao classificar (categoria inativa) mostra o erro e mantém o item', async () => {
    abrirApp('/lancamentos/pendentes', {
      'GET /api/v1/lancamentos': () => respostaJson(200, pagina([lancamento()])),
      'PUT /api/v1/lancamentos/7/categoria': () =>
        respostaProblema(422, 'CATEGORIA_INATIVA', 'Categoria inativa.'),
    });
    await screen.findByText('07/12/2026 · Comper · R$ 45,90');
    fireEvent.change(screen.getByLabelText('Categoria de Comper'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Classificar' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByLabelText('Categoria de Comper')).toBeTruthy();
    await ocioso();
  });

  test('foco: após classificar vai ao próximo item e, esvaziando, ao título', async () => {
    let restantes = [lancamento({ id: 7 }), lancamento({ id: 8, estabelecimento: 'Padaria' })];
    abrirApp('/lancamentos/pendentes', {
      'GET /api/v1/lancamentos': () => respostaJson(200, pagina(restantes)),
      'PUT /api/v1/lancamentos/:id/categoria': () => respostaJson(200, lancamento()),
      'PUT /api/v1/lancamentos/7/categoria': () => {
        restantes = restantes.filter((x) => x.id !== 7);
        return respostaJson(200, lancamento());
      },
      'PUT /api/v1/lancamentos/8/categoria': () => {
        restantes = [];
        return respostaJson(200, lancamento());
      },
    });
    await screen.findByLabelText('Categoria de Padaria');
    fireEvent.change(screen.getByLabelText('Categoria de Comper'), { target: { value: '7' } });
    // Em `act`: a mutação começa antes do waitFor (sem ele o PUT podia atrasar segundos na suíte cheia).
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Classificar' })[0] as HTMLElement);
    });
    await waitFor(() => expect(screen.queryByLabelText('Categoria de Comper')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Categoria de Padaria')));
    fireEvent.change(await screen.findByLabelText('Categoria de Padaria'), { target: { value: '7' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Classificar' }));
    });
    await screen.findByText('Nenhum lançamento sem categoria.');
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'Pendentes de classificação' }),
      ),
    );
    await ocioso();
  });

  test('revisão final #14: foco -1 com a lista ainda cheia é descartado (não rouba o foco depois)', async () => {
    let restantes = [lancamento({ id: 7 })];
    const { queryClient } = abrirApp('/lancamentos/pendentes', {
      'GET /api/v1/lancamentos': () => respostaJson(200, pagina(restantes)),
      'PUT /api/v1/lancamentos/7/categoria': () => {
        // Outro lançamento sem categoria apareceu entre a leitura e a classificação.
        restantes = [lancamento({ id: 9, estabelecimento: 'Feira' })];
        return respostaJson(200, lancamento());
      },
    });
    fireEvent.change(await screen.findByLabelText('Categoria de Comper'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Classificar' }));
    const feira = await screen.findByLabelText('Categoria de Feira');
    await ocioso();
    feira.focus();
    restantes = [];
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['lancamentos'] });
    });
    await screen.findByText('Nenhum lançamento sem categoria.');
    const titulo = screen.getByRole('heading', { name: 'Pendentes de classificação' });
    expect(document.activeElement).not.toBe(titulo);
    await ocioso();
  });

  test('falha ao carregar categorias mostra aviso', async () => {
    abrirApp('/lancamentos/pendentes', {
      'GET /api/v1/lancamentos': () => respostaJson(200, pagina([lancamento()])),
      'GET /api/v1/categorias': () => respostaJson(500, { code: 'x' }),
    });
    expect(await screen.findByRole('alert')).toBeTruthy();
    await ocioso();
  });

  test('T2-O5 CA-D05: toque numa categoria rápida classifica com uma chamada', async () => {
    let classificado = false;
    const f = abrirApp('/lancamentos/pendentes', {
      'GET /api/v1/lancamentos': () => respostaJson(200, pagina(classificado ? [] : [lancamento()])),
      'PUT /api/v1/lancamentos/7/categoria': () => {
        classificado = true;
        return respostaJson(200, lancamento());
      },
    });
    await screen.findByText('07/12/2026 · Comper · R$ 45,90');
    const grupo = screen.getByRole('group', { name: 'Categorias rápidas' });
    const botao = grupo.querySelector('button') as HTMLButtonElement;
    fireEvent.click(botao);
    await waitFor(() => expect(f.chamadas.filter((c) => c.method === 'PUT')).toHaveLength(1));
    expect(await screen.findByText('Tudo classificado')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver lançamentos' })).toBeTruthy();
    await ocioso();
  });
});
