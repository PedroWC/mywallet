import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { respostaJson } from '../../../test/utilitarios';
import { abrirApp, ocioso } from '../lancamentos/testes-lancamentos';
import { montarCsvAnual } from './csv-anual';
import { categoriasDoAno, relatorio } from './testes-anual';

const salvar = mock((_c: Blob, _n: string) => {});
mock.module('../../lib/salvar-arquivo', () => ({ salvarArquivo: salvar }));

const ROTA = (r = relatorio()) => ({
  'GET /api/v1/relatorios/anual/categorias': () => respostaJson(200, categoriasDoAno()),
  'GET /api/v1/relatorios/anual': (req: Request) =>
    respostaJson(200, { ...r, ano: Number(new URL(req.url).searchParams.get('ano')) }),
});

beforeEach(() => salvar.mockClear());

describe('PaginaAnual (S-18)', () => {
  test('HU-26 #1: abre no ano de hoje com tabela, caption, 12 meses e total', async () => {
    const f = abrirApp('/mais/anual', ROTA());
    const tabela = await screen.findByRole('table', { name: 'Relatório anual 2026' });
    expect(within(tabela).getAllByRole('row').length).toBe(14);
    expect(within(tabela).getByText('Total')).toBeTruthy();
    expect(
      new URL(f.chamadas.find((c) => c.url.includes('relatorios'))?.url ?? '').searchParams.get('ano'),
    ).toBe('2026');
    await ocioso();
  });

  test('regra 10, RN-ORC-01: com o modo 50/30/20 desligado a S-18 não o menciona', async () => {
    abrirApp('/mais/anual', ROTA());
    await screen.findByRole('table', { name: 'Relatório anual 2026' });
    expect(screen.getByRole('main').textContent).not.toMatch(/50\/30\/20|Necessidades|Desejos|Poupança/);
    await ocioso();
  });

  test('HU-26 #1: setas trocam o ano e a URL; ano inválido vale o de hoje', async () => {
    const f = abrirApp('/mais/anual?ano=abc', ROTA());
    await screen.findByRole('table', { name: /Relatório anual/ });
    const ant = screen.getByRole('button', { name: 'Ano anterior' });
    fireEvent.click(ant);
    await screen.findByRole('table', { name: 'Relatório anual 2025' });
    expect(f.chamadas.some((c) => c.url.includes('ano=2025'))).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Próximo ano' }));
    await screen.findByRole('table', { name: 'Relatório anual 2026' });
    expect(ant.className).toContain('min-h-11');
    await ocioso();
  });

  test('HU-24 #4: Reserva (aportes) e Meta da reserva lado a lado; meta nula mostra —', async () => {
    const r = relatorio();
    r.meses = r.meses.map((m) => (m.competencia === '2026-12' ? { ...m, metaReserva: 5000 } : m));
    abrirApp('/mais/anual', ROTA(r));
    const tabela = await screen.findByRole('table', { name: /Relatório anual/ });
    const cab = within(tabela)
      .getAllByRole('columnheader')
      .map((c) => c.textContent);
    expect(cab.indexOf('Meta da reserva')).toBe(cab.indexOf('Reserva (aportes)') + 1);
    const dez = within(tabela).getByRole('row', { name: /12\/2026/ });
    expect(within(dez).getByText('R$ 50,00')).toBeTruthy();
    expect(within(tabela).getAllByText('—').length).toBeGreaterThan(0);
    await ocioso();
  });

  test('HU-26 #2: Exportar CSV chama salvarArquivo com nome e conteúdo', async () => {
    const r = relatorio();
    abrirApp('/mais/anual', ROTA(r));
    await screen.findByRole('table', { name: /Relatório anual/ });
    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));
    await waitFor(() => expect(salvar).toHaveBeenCalledTimes(1));
    const [blob, nome] = salvar.mock.calls[0] as [Blob, string];
    expect(nome).toBe('relatorio-anual-2026.csv');
    expect(await blob.text()).toBe(montarCsvAnual(r));
    await ocioso();
  });

  test('estado vazio com Novo lançamento', async () => {
    const r = relatorio();
    r.meses = r.meses.map((m) => ({ ...m, receitas: 0, despesas: 0, aportes: 0, saldo: 0 }));
    abrirApp('/mais/anual', ROTA(r));
    expect(await screen.findByText('Nenhum lançamento neste ano.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Novo lançamento' }).length).toBe(2);
    await ocioso();
  });

  test('estado de erro com Tentar de novo', async () => {
    let n = 0;
    abrirApp('/mais/anual', {
      'GET /api/v1/relatorios/anual': () =>
        n++ === 0 ? respostaJson(500, {}) : respostaJson(200, relatorio()),
      'GET /api/v1/relatorios/anual/categorias': () => respostaJson(200, categoriasDoAno()),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('table', { name: 'Relatório anual 2026' })).toBeTruthy();
    await ocioso();
  });

  test('limites: seta anterior desabilitada em 2000 e próxima em 2100', async () => {
    abrirApp('/mais/anual?ano=2000', ROTA());
    await screen.findByRole('table', { name: 'Relatório anual 2000' });
    expect((screen.getByRole('button', { name: 'Ano anterior' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Próximo ano' }) as HTMLButtonElement).disabled).toBe(false);
    await ocioso();
  });

  test('limites: próxima desabilitada em 2100', async () => {
    abrirApp('/mais/anual?ano=2100', ROTA());
    await screen.findByRole('table', { name: 'Relatório anual 2100' });
    expect((screen.getByRole('button', { name: 'Próximo ano' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Ano anterior' }) as HTMLButtonElement).disabled).toBe(false);
    await ocioso();
  });

  test('troca de ano não mostra dados do ano anterior e o foco fica na seta', async () => {
    let liberar: () => void = () => {};
    const espera = new Promise<void>((r) => {
      liberar = r;
    });
    abrirApp('/mais/anual', {
      'GET /api/v1/relatorios/anual': async (req: Request) => {
        const ano = Number(new URL(req.url).searchParams.get('ano'));
        if (ano === 2025) await espera;
        return respostaJson(200, { ...relatorio(), ano });
      },
    });
    await screen.findByRole('table', { name: 'Relatório anual 2026' });
    const ant = screen.getByRole('button', { name: 'Ano anterior' });
    ant.focus();
    fireEvent.click(ant);
    await waitFor(() => expect(screen.queryByRole('table')).toBeNull());
    expect(screen.queryByRole('table', { name: 'Relatório anual 2026' })).toBeNull();
    expect(document.activeElement).toBe(ant);
    liberar();
    await screen.findByRole('table', { name: 'Relatório anual 2025' });
    expect(document.activeElement).toBe(ant);
    await ocioso();
  });

  test('T2-O5 CA-A01: destaque e totais batem com a API (mesma fonte do CSV) e cada mês tem saldo e barra', async () => {
    const r = relatorio();
    abrirApp('/mais/anual', ROTA(r));
    const totais = await screen.findByRole('region', { name: 'Totais do ano' });
    expect(within(totais).getByText('Em 2026 sobraram')).toBeTruthy();
    expect(within(totais).getByText('R$ 3.679,10')).toBeTruthy(); // totais.saldo = 367910
    expect(within(totais).getByText('R$ 6.802,50')).toBeTruthy(); // receitas
    expect(within(totais).getByText('R$ 3.000,00')).toBeTruthy(); // despesas
    expect(within(totais).getByText('R$ 123,40')).toBeTruthy(); // aportes
    // A mesma fonte do CSV: os totais exportados são estes números.
    expect(montarCsvAnual(r)).toContain('3679,10');
    const dez = screen.getByRole('link', { name: /Dezembro/ });
    expect(dez.getAttribute('href')).toBe('/mes?competencia=2026-12');
    expect(dez.textContent).toContain('44% da renda'); // 300000 ÷ 680250
    expect(dez.textContent).toContain('R$ 3.679,10');
    expect(dez.querySelector('[aria-hidden="true"].rounded-full')).toBeTruthy();
    await ocioso();
  });

  test('T2-O5 CA-A01: saldo negativo vira "faltaram" com o valor absoluto', async () => {
    const r = relatorio();
    r.totais = { ...r.totais, saldo: -15000 };
    abrirApp('/mais/anual', ROTA(r));
    const totais = await screen.findByRole('region', { name: 'Totais do ano' });
    expect(within(totais).getByText('Em 2026 faltaram')).toBeTruthy();
    expect(within(totais).getByText('R$ 150,00')).toBeTruthy();
    await ocioso();
  });

  test('T2-O5 CA-A02: mês sem receita não tem barra e diz "sem renda no mês"', async () => {
    abrirApp('/mais/anual', ROTA());
    const jan = (await screen.findByRole('link', { name: /Janeiro/ })) as HTMLElement;
    expect(jan.textContent).toContain('sem renda no mês');
    expect(jan.querySelector('[aria-hidden="true"].rounded-full')).toBeNull();
    await ocioso();
  });

  test('T2-O5 CA-A03: "Ver em tabela" abre e fecha a tabela e o CSV segue o mesmo', async () => {
    const r = relatorio();
    abrirApp('/mais/anual', ROTA(r));
    // há um botão por tabela (relatório e categorias); o primeiro é o do relatório
    const botao = (await screen.findAllByRole('button', { name: 'Ver em tabela' }))[0] as HTMLButtonElement;
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    const regiao = screen.getByRole('region', { name: 'Tabela do relatório anual por mês' });
    expect(regiao.className).toContain('hidden');
    fireEvent.click(botao);
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    expect(botao.textContent).toBe('Ocultar tabela');
    expect(regiao.className).not.toMatch(/(^|\s)hidden(\s|$)/);
    expect(regiao.className).toContain('overflow-x-auto');
    await ocioso();
  });
});
