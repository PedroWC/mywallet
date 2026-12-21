import { describe, expect, test } from 'bun:test';
import { screen } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, ocioso } from '../lancamentos/testes-lancamentos';
import { saldo } from './testes-a-receber';

describe('PaginaAReceber (S-15)', () => {
  test('HU-23 #1: lista o responsável com situação, valor e o total', async () => {
    abrirApp('/mais/a-receber', {
      'GET /api/v1/a-receber': () => respostaJson(200, { itens: [saldo()], totalAReceber: 8290 }),
    });
    const link = await screen.findByRole('link', { name: /Mãe deve a você/ });
    await ocioso();
    expect(link.getAttribute('href')).toBe('/mais/a-receber/4');
    expect(link.textContent).toContain('R$ 82,90');
    expect(screen.getByText('Total a receber').parentElement?.textContent).toContain('R$ 82,90');
  });

  test('HU-23 #4: saldo negativo mostra Você deve a Pai e o valor', async () => {
    abrirApp('/mais/a-receber', {
      'GET /api/v1/a-receber': () =>
        respostaJson(200, {
          itens: [
            saldo({ responsavel: { id: 5, nome: 'Pai', ativo: false }, saldo: -500, situacao: 'VOCE_DEVE' }),
          ],
          totalAReceber: 0,
        }),
    });
    const link = await screen.findByRole('link', { name: /Você deve a Pai/ });
    await ocioso();
    expect(link.textContent).toContain('R$ 5,00');
    expect(link.textContent).toContain('(inativo)');
  });

  test('vazio', async () => {
    abrirApp('/mais/a-receber', {
      'GET /api/v1/a-receber': () => respostaJson(200, { itens: [], totalAReceber: 0 }),
    });
    expect(await screen.findByText('Nenhum responsável além de você.')).toBeTruthy();
    await ocioso();
  });

  test('erro: Tentar de novo', async () => {
    abrirApp('/mais/a-receber', {
      'GET /api/v1/a-receber': () => respostaProblema(500, 'ERRO_INTERNO', 'Falha.'),
    });
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    await ocioso();
  });

  test('T2-O5 CA-M02: o total vem em destaque antes da lista e o responsável tem a inicial', async () => {
    abrirApp('/mais/a-receber', {
      'GET /api/v1/a-receber': () => respostaJson(200, { itens: [saldo()], totalAReceber: 8290 }),
    });
    const link = await screen.findByRole('link', { name: /Mãe deve a você/ });
    await ocioso();
    const total = screen.getByText('Total a receber');
    expect(total.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(link.textContent?.startsWith('M')).toBe(true);
  });
});
