import { describe, expect, test } from 'bun:test';
import { screen } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, ocioso } from '../lancamentos/testes-lancamentos';
import { faturaResumo } from './testes-faturas';

describe('PaginaFaturas (S-10)', () => {
  test('HU-18: lista a fatura com meio, mês, status, diferença e pendências', async () => {
    abrirApp('/faturas', { 'GET /api/v1/faturas': () => respostaJson(200, { itens: [faturaResumo()] }) });
    const link = await screen.findByRole('link', { name: /C6 crédito · 12\/2026/ });
    await ocioso();
    expect(link.getAttribute('href')).toBe('/faturas/9');
    expect(screen.getByText('Em conferência')).toBeTruthy();
    expect(screen.getByText('2 pendências')).toBeTruthy();
    expect(screen.getByText(/Diferença R\$/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Importar fatura' }).getAttribute('href')).toBe(
      '/faturas/importar',
    );
  });

  test('vazio: mensagem e ação Importar fatura', async () => {
    abrirApp('/faturas', { 'GET /api/v1/faturas': () => respostaJson(200, { itens: [] }) });
    expect(await screen.findByText('Nenhuma fatura importada.')).toBeTruthy();
    await ocioso();
    expect(screen.getByRole('link', { name: 'Importar fatura' })).toBeTruthy();
  });

  test('erro 500: Tentar de novo', async () => {
    abrirApp('/faturas', {
      'GET /api/v1/faturas': () => respostaProblema(500, 'ERRO_INTERNO', 'Falha.'),
    });
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    await ocioso();
  });
});
