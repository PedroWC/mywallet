import { describe, expect, test } from 'bun:test';
import { fireEvent, screen } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, corpoDe, ocioso } from '../lancamentos/testes-lancamentos';

const viagem = { id: 3, nome: 'Viagem Bonito', quantidade: 2, total: 342000 };

async function abrir(itens: unknown[], extra: Parameters<typeof abrirApp>[1] = {}) {
  const f = abrirApp('/mais/etiquetas', {
    'GET /api/v1/etiquetas': () => respostaJson(200, { itens }),
    ...extra,
  });
  await screen.findByRole('heading', { name: 'Etiquetas' });
  await ocioso();
  return f;
}

describe('T2-O3 #8 CA-E14: tela de etiquetas', () => {
  test('estado vazio convida a criar a primeira', async () => {
    await abrir([]);
    expect(await screen.findByText(/ainda não tem etiquetas/)).toBeTruthy();
  });

  test('T2-O5 CA-M05: vazio tem a ação Criar etiqueta, que leva o foco ao campo', async () => {
    await abrir([]);
    fireEvent.click(await screen.findByRole('button', { name: 'Criar etiqueta' }));
    expect(document.activeElement).toBe(screen.getByLabelText('Nova etiqueta'));
  });

  test('lista com quantidade e total do evento, e link para os lançamentos', async () => {
    await abrir([viagem]);
    const link = await screen.findByRole('link', { name: 'Viagem Bonito' });
    expect(link.getAttribute('href')).toBe('/lancamentos?etiquetaId=3');
    expect(screen.getByText('2 lançamentos')).toBeTruthy();
    expect(screen.getByText(/3\.420,00/)).toBeTruthy();
  });

  test('cria uma etiqueta; nome repetido mostra o erro do servidor', async () => {
    const f = await abrir([viagem], {
      'POST /api/v1/etiquetas': () =>
        respostaProblema(409, 'ETIQUETA_NOME_REPETIDO', 'Já existe uma etiqueta com esse nome.'),
    });
    fireEvent.change(screen.getByLabelText('Nova etiqueta'), { target: { value: 'viagem bonito' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar' }));
    expect(await screen.findByText('Já existe uma etiqueta com esse nome.')).toBeTruthy();
    const post = f.chamadas.find((c) => c.method === 'POST');
    expect(await corpoDe(post as Request)).toEqual({ nome: 'viagem bonito' });
  });

  test('excluir pede confirmação e avisa que os lançamentos ficam', async () => {
    const f = await abrir([viagem], {
      'DELETE /api/v1/etiquetas/3': () => new Response(null, { status: 204 }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir Viagem Bonito' }));
    expect(await screen.findByText(/Os lançamentos continuam/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Excluir' }).at(-1) as HTMLElement);
    await ocioso();
    expect(f.chamadas.some((c) => c.method === 'DELETE')).toBe(true);
  });

  test('falha ao carregar mostra "Tentar de novo"', async () => {
    abrirApp('/mais/etiquetas', { 'GET /api/v1/etiquetas': () => respostaJson(500, {}) });
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
  });
});
