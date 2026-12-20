import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { criarFetchFalso, renderizarComApp, respostaJson, sessaoDto } from '../../../test/utilitarios';
import { CHAVE_MODO_DISCRETO, ProvedorModoDiscreto } from '../../lib/modo-discreto';
import { abrirApp, ocioso } from '../lancamentos/testes-lancamentos';
import { CategoriasDoAno } from './CategoriasDoAno';
import { montarCsvCategorias } from './csv-categorias';
import { categoriasDoAno, relatorio } from './testes-anual';

const salvar = mock((_c: Blob, _n: string) => {});
mock.module('../../lib/salvar-arquivo', () => ({ salvarArquivo: salvar }));

const rotas = (cat: () => Response = () => respostaJson(200, categoriasDoAno())) => ({
  'GET /api/v1/relatorios/anual': () => respostaJson(200, relatorio()),
  'GET /api/v1/relatorios/anual/categorias': cat,
});

beforeEach(() => salvar.mockClear());

describe('T2-O2 CA-06: categorias ao longo do ano (S-18)', () => {
  test('mostra a matriz com variação com texto e sinal, e a linha sem categoria', async () => {
    abrirApp('/mais/anual', rotas());
    const t = await screen.findByRole('table', { name: 'Categorias ao longo do ano 2026' });
    const mercado = within(t).getByRole('row', { name: /Mercado/ });
    expect(within(mercado).getByText('▲ +50%')).toBeTruthy();
    expect(within(mercado).getByText('Subiu 50% sobre o mês anterior')).toBeTruthy();
    expect(within(t).getByText('Sem categoria')).toBeTruthy();
    expect(within(t).getAllByText('Sem base de comparação').length).toBeGreaterThan(0);
    await ocioso();
  });

  test('CA-18: modo discreto oculta os valores da matriz', async () => {
    window.localStorage.setItem(CHAVE_MODO_DISCRETO, '1');
    renderizarComApp(
      <ProvedorModoDiscreto>
        <CategoriasDoAno ano={2026} />
      </ProvedorModoDiscreto>,
      { fetch: criarFetchFalso(rotas()).fetch, sessaoInicial: sessaoDto('USER') },
    );
    const t = await screen.findByRole('table', { name: 'Categorias ao longo do ano 2026' });
    expect(t.textContent).not.toMatch(/100,00|150,00/);
    expect(t.textContent).toContain('R$ •••');
    window.localStorage.removeItem(CHAVE_MODO_DISCRETO);
    await ocioso();
  });

  test('vazio: sem despesas mostra a mensagem', async () => {
    abrirApp(
      '/mais/anual',
      rotas(() =>
        respostaJson(
          200,
          categoriasDoAno({
            categorias: [],
            semCategoria: { ...categoriasDoAno().semCategoria, meses: new Array(12).fill(0), total: 0 },
            totaisPorMes: new Array(12).fill(0),
          }),
        ),
      ),
    );
    expect(await screen.findByText('Nenhuma despesa neste ano.')).toBeTruthy();
    await ocioso();
  });

  test('erro: mostra a mensagem e "Tentar de novo"', async () => {
    abrirApp(
      '/mais/anual',
      rotas(() => respostaJson(500, { code: 'ERRO_INTERNO', title: 'x', status: 500 })),
    );
    expect(await screen.findByRole('button', { name: /Tentar de novo/ })).toBeTruthy();
    await ocioso();
  });

  test('exportar gera o CSV da matriz', async () => {
    abrirApp('/mais/anual', rotas());
    await screen.findByRole('table', { name: 'Categorias ao longo do ano 2026' });
    fireEvent.click(screen.getByRole('button', { name: 'Exportar categorias (CSV)' }));
    await waitFor(() => expect(salvar).toHaveBeenCalled());
    expect(salvar.mock.calls[0]?.[1]).toBe('categorias-2026.csv');
    await ocioso();
  });

  test('CSV: cabeçalho com 12 meses, linhas por categoria e total', () => {
    const csv = montarCsvCategorias(categoriasDoAno());
    const linhas = csv.replace('\uFEFF', '').split('\r\n');
    expect(linhas[0]).toContain('Categoria;01/2026');
    expect(linhas[1]).toMatch(/^Mercado;100,00;150,00/);
    expect(linhas.at(-2)).toMatch(/^Total;100,00;239,99/);
  });
});
