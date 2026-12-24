import { describe, expect, test } from 'bun:test';
import type { LancamentoDto } from '@extrato/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { type RotasFalsas, respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, lancamento, listagens, ocioso, pagina } from './testes-lancamentos';

const PADARIA = lancamento({ id: 8, estabelecimento: 'Padaria' });

/** Lista com servidor falso que exclui e restaura de verdade. */
async function abrirLista(rotas: RotasFalsas = {}) {
  const todos = [lancamento(), PADARIA];
  const excluidos = new Set<number>();
  const visiveis = (): LancamentoDto[] => todos.filter((l) => !excluidos.has(l.id));
  const doServidor: RotasFalsas = {};
  for (const l of todos) {
    doServidor[`DELETE /api/v1/lancamentos/${l.id}`] = () => {
      excluidos.add(l.id);
      return respostaJson(204);
    };
    doServidor[`POST /api/v1/lancamentos/${l.id}/restaurar`] = () => {
      excluidos.delete(l.id);
      return respostaJson(200, l);
    };
  }
  const f = abrirApp('/lancamentos', {
    'GET /api/v1/lancamentos': () => respostaJson(200, pagina(visiveis())),
    ...doServidor,
    ...rotas,
  });
  await screen.findByText('Comper');
  return f;
}

async function excluir(estabelecimento: string) {
  fireEvent.click(screen.getByRole('button', { name: `Ações de ${estabelecimento}` }));
  fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
  // Booleano, e não o elemento: `expect` de um nó do DOM que falha dentro do `waitFor` demora segundos.
  await waitFor(() => expect(screen.queryByText(estabelecimento) === null).toBe(true));
}

const restauracoes = (f: { chamadas: Request[] }) =>
  f.chamadas
    .filter((c) => c.method === 'POST' && c.url.endsWith('/restaurar'))
    .map((c) => new URL(c.url).pathname);

/** Região de avisos do app (`role="status"`), onde o leitor de tela ouve o resultado. */
const aviso = (texto: string) =>
  waitFor(() => {
    const regiao = screen.getAllByRole('status').find((r) => r.textContent?.includes(texto));
    expect(regiao, texto).toBeDefined();
    return regiao as HTMLElement;
  });
const desfazer = async () =>
  fireEvent.click(within(await aviso('Excluído.')).getByRole('button', { name: 'Desfazer' }));

describe('Excluído. Desfazer (HU-11 #5, RN-LAN-13)', () => {
  test('C-01 CA-09: excluir anuncia "Excluído." com Desfazer; desfazer restaura e atualiza a lista', async () => {
    const f = await abrirLista();
    await excluir('Comper');
    const antes = listagens(f).length;
    await desfazer();
    await aviso('Lançamento de volta.');
    expect(restauracoes(f)).toEqual(['/api/v1/lancamentos/7/restaurar']);
    expect(await screen.findByText('Comper')).toBeTruthy();
    expect(listagens(f).length).toBeGreaterThan(antes);
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
    await ocioso();
  });

  test('C-01 CA-09: dois excluídos em seguida: Desfazer age sobre o último', async () => {
    const f = await abrirLista();
    await excluir('Comper');
    await excluir('Padaria');
    expect(screen.getAllByRole('button', { name: 'Desfazer' })).toHaveLength(1);
    await desfazer();
    expect(await screen.findByText('Padaria')).toBeTruthy();
    expect(restauracoes(f)).toEqual(['/api/v1/lancamentos/8/restaurar']);
    await ocioso();
  });

  for (const code of ['RESTAURACAO_EXPIRADA', 'RESTAURACAO_INDISPONIVEL']) {
    test(`C-01 CA-09: 409 ${code} explica e não oferece Desfazer de novo`, async () => {
      await abrirLista({
        'POST /api/v1/lancamentos/7/restaurar': () => respostaProblema(409, code, 'detalhe'),
      });
      await excluir('Comper');
      await desfazer();
      await aviso('Não dá mais para desfazer esta exclusão.');
      expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
      await ocioso();
    });
  }

  test('C-01 CA-09: sem rede a mensagem explica e Desfazer continua; a nova tentativa funciona', async () => {
    let tentativas = 0;
    const f = await abrirLista({
      'POST /api/v1/lancamentos/7/restaurar': () => {
        tentativas++;
        if (tentativas === 1) throw new TypeError('Failed to fetch');
        return respostaJson(200, lancamento());
      },
    });
    await excluir('Comper');
    await desfazer();
    const falha = await aviso('Não foi possível desfazer.');
    fireEvent.click(within(falha).getByRole('button', { name: 'Desfazer' }));
    await aviso('Lançamento de volta.');
    expect(restauracoes(f)).toHaveLength(2);
    await ocioso();
  });

  test('C-01 CA-09: excluir no detalhe volta para a lista e o aviso continua lá, com Desfazer', async () => {
    const f = abrirApp('/lancamentos/7', {
      'GET /api/v1/lancamentos/7': () => respostaJson(200, lancamento()),
      'GET /api/v1/lancamentos': () => respostaJson(200, pagina([PADARIA])),
      'DELETE /api/v1/lancamentos/7': () => respostaJson(204),
      'POST /api/v1/lancamentos/7/restaurar': () => respostaJson(200, lancamento()),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Mais ações' }));
    const folha = await screen.findByRole('dialog');
    fireEvent.click(within(folha).getByRole('button', { name: 'Excluir' }));
    fireEvent.click(within(folha).getByRole('button', { name: 'Confirmar' }));
    await screen.findByRole('heading', { name: 'Lançamentos' });
    await desfazer();
    await aviso('Lançamento de volta.');
    expect(restauracoes(f)).toEqual(['/api/v1/lancamentos/7/restaurar']);
    await ocioso();
  });
});
