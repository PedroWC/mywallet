import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor } from '@testing-library/react';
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
});
