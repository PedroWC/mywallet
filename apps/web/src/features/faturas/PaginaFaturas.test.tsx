import { describe, expect, test } from 'bun:test';
import { screen } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, ocioso } from '../lancamentos/testes-lancamentos';
import { faturaResumo } from './testes-faturas';

describe('PaginaFaturas (S-10)', () => {
  test('HU-18: lista a fatura com meio, mês, status, diferença e pendências', async () => {
    abrirApp('/faturas', { 'GET /api/v1/faturas': () => respostaJson(200, { itens: [faturaResumo()] }) });
    const link = await screen.findByRole('link', {
      name: /^Fatura de 12\/2026: C6 crédito.*Diferença.*Em conferência/,
    });
    await ocioso();
    expect(link.getAttribute('href')).toBe('/faturas/9');
    expect(screen.getByText('Em conferência').textContent).toBe('Em conferência');
    expect(screen.getByText(/Diferença R\$.*2 pendências/)).toBeTruthy();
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

  test('T2-O5 CA-M03: faturas de meses diferentes aparecem agrupadas por mês, a mais recente primeiro', async () => {
    abrirApp('/faturas', {
      'GET /api/v1/faturas': () =>
        respostaJson(200, {
          itens: [
            faturaResumo({ id: 1, competencia: '2026-11' }),
            faturaResumo({ id: 2, competencia: '2026-12' }),
            faturaResumo({ id: 3, competencia: '2026-12' }),
          ],
        }),
    });
    await screen.findAllByRole('link', { name: /C6 crédito/ });
    await ocioso();
    const titulos = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(titulos).toEqual(['12/2026', '11/2026']);
    const hrefs = screen.getAllByRole('link', { name: /C6 crédito/ }).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/faturas/3', '/faturas/2', '/faturas/1']);
  });
});
