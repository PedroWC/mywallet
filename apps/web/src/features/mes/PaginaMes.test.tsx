import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { respostaJson } from '../../../test/utilitarios';
import { abrirApp, lancamento, ocioso } from '../lancamentos/testes-lancamentos';
import { resumoMes } from './testes-mes';

const salvar = mock((_c: Blob, _n: string) => {});
mock.module('../../lib/salvar-arquivo', () => ({ salvarArquivo: salvar }));
beforeEach(() => salvar.mockClear());

const porMes = (novembro: () => Response, dezembro = resumoMes()) => ({
  'GET /api/v1/mes/resumo': (req: Request) =>
    new URL(req.url).searchParams.get('competencia') === '2026-11' ? novembro() : respostaJson(200, dezembro),
});

const RESUMO = (r = resumoMes()) => ({ 'GET /api/v1/mes/resumo': () => respostaJson(200, r) });
const resumos = (f: { chamadas: Request[] }) =>
  f.chamadas.filter((c) => c.method === 'GET' && new URL(c.url).pathname === '/api/v1/mes/resumo');

describe('PaginaMes (S-04)', () => {
  test('atalhos: Ver lançamentos e Novo lançamento', async () => {
    abrirApp('/mes', RESUMO());
    const link = await screen.findByRole('link', { name: 'Ver lançamentos' });
    expect(link.getAttribute('href')).toBe('/lancamentos?competencia=2026-12');
    const botoes = screen.getAllByRole('button', { name: 'Novo lançamento' });
    const principal = botoes.find((b) => b.closest('main')) as HTMLElement;
    await act(async () => {
      fireEvent.click(principal);
      await import('../lancamentos/FolhaLancamento');
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(await screen.findByRole('dialog', { name: 'Novo lançamento' })).toBeTruthy();
    await ocioso();
  });

  test('HU-16 #1: título, saldo, receitas/despesas, gasto por dia e projeção', async () => {
    abrirApp('/mes', RESUMO());
    expect(await screen.findByRole('heading', { level: 1, name: 'Dezembro 2026' })).toBeTruthy();
    expect(await screen.findByText('R$ 3.802,50')).toBeTruthy();
    expect(screen.getByText('Saldo do mês')).toBeTruthy();
    expect(screen.getByText('Receitas R$ 6.802,50 · Despesas R$ 2.500,00')).toBeTruthy();
    expect(screen.getByText('Gasto por dia').nextElementSibling?.textContent).toBe('R$ 94,40');
    expect(screen.getByText('Projeção').nextElementSibling?.textContent).toBe('R$ 4.426,40');
    expect(screen.getByRole('link', { name: 'Configurações' })).toBeTruthy();
    await ocioso();
  });

  test('HU-16 #2/#3: totais por cartão, responsável e categoria são links para a lista filtrada', async () => {
    abrirApp('/mes', RESUMO());
    const cartao = await screen.findByRole('link', { name: 'C6 crédito R$ 949,06' });
    expect(cartao.getAttribute('href')).toBe('/lancamentos?competencia=2026-12&meioId=3');
    expect(screen.getByRole('link', { name: /^Mãe/ }).getAttribute('href')).toBe(
      '/lancamentos?competencia=2026-12&responsavelId=4',
    );
    expect(screen.getByRole('link', { name: /^Mercado/ }).getAttribute('href')).toBe(
      '/lancamentos?competencia=2026-12&categoriaId=7',
    );
    expect(screen.getByRole('link', { name: /^Sem categoria/ }).getAttribute('href')).toBe(
      '/lancamentos?competencia=2026-12&semCategoria=true',
    );
    await ocioso();
  });

  test('HU-16 #2: o link abre S-06 com o filtro da URL e o chip', async () => {
    const f = abrirApp('/lancamentos?competencia=2026-12&meioId=3', {
      'GET /api/v1/lancamentos': () =>
        respostaJson(200, {
          itens: [],
          total: 0,
          pagina: 1,
          tamanho: 50,
          totais: { saidas: 0, entradas: 0, liquido: 0 },
        }),
    });
    expect(await screen.findByRole('button', { name: 'Remover filtro C6 crédito' })).toBeTruthy();
    await waitFor(() =>
      expect(
        f.chamadas.some((c) => {
          const u = new URL(c.url);
          return u.pathname === '/api/v1/lancamentos' && u.searchParams.get('meioId') === '3';
        }),
      ).toBe(true),
    );
    await ocioso();
  });

  test('HU-16 #4: a receber de terceiros', async () => {
    abrirApp('/mes', RESUMO(resumoMes({ aReceber: 8290 })));
    const link = await screen.findByRole('link', { name: /A receber/ });
    expect(link.textContent).toContain('R$ 82,90');
    expect(link.getAttribute('href')).toBe('/mais/a-receber');
    await ocioso();
  });

  test('HU-16 #4: sem a receber, a linha não aparece', async () => {
    abrirApp('/mes', RESUMO(resumoMes({ aReceber: 0 })));
    await screen.findByText('Projeção');
    expect(screen.queryByText('A receber')).toBeNull();
    await ocioso();
  });

  test('HU-16 #5/RF-MES-06: Mês anterior troca a competência e esconde a projeção nula', async () => {
    const f = abrirApp('/mes', {
      'GET /api/v1/mes/resumo': (req) =>
        respostaJson(
          200,
          new URL(req.url).searchParams.get('competencia') === '2026-11'
            ? resumoMes({ competencia: '2026-11', periodo: 'PASSADO', projecao: null })
            : resumoMes(),
        ),
    });
    await screen.findByText('Projeção');
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Novembro 2026' })).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Projeção')).toBeNull());
    expect(resumos(f).some((c) => new URL(c.url).searchParams.get('competencia') === '2026-11')).toBe(true);
    await ocioso();
  });

  test('HU-14 #1: aviso de fixos pendentes gera e recarrega o resumo', async () => {
    let gerado = false;
    const f = abrirApp('/mes', {
      'GET /api/v1/mes/resumo': () => respostaJson(200, resumoMes({ fixosPendentes: gerado ? 0 : 2 })),
      'GET /api/v1/recorrencias/geracao': () =>
        respostaJson(200, {
          competencia: '2026-12',
          itens: [
            {
              recorrenciaId: 1,
              descricao: 'Aluguel',
              data: '2026-12-05',
              valor: 100000,
              valorVariavel: false,
              jaGerado: false,
            },
          ],
        }),
      'POST /api/v1/recorrencias/geracao': () => {
        gerado = true;
        return respostaJson(200, { criados: 1, lancamentos: [] });
      },
    });
    expect(await screen.findByText('Fixos ainda não gerados')).toBeTruthy();
    expect(screen.getByText('A projeção não inclui os fixos ainda não gerados.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Gerar fixos' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(screen.queryByText('Fixos ainda não gerados')).toBeNull());
    expect(f.chamadas.some((c) => c.method === 'POST' && c.url.endsWith('/recorrencias/geracao'))).toBe(true);
    expect(resumos(f).length).toBeGreaterThanOrEqual(2);
    await ocioso();
  });

  test('HU-14 #1: sem fixos pendentes não há aviso', async () => {
    abrirApp('/mes', RESUMO());
    await screen.findByText('Saldo do mês');
    expect(screen.queryByText('Fixos ainda não gerados')).toBeNull();
    expect(screen.queryByText('A projeção não inclui os fixos ainda não gerados.')).toBeNull();
    await ocioso();
  });

  test('lançamentos sem categoria: link para pendentes', async () => {
    abrirApp('/mes', RESUMO(resumoMes({ pendentesClassificacao: 3 })));
    const link = await screen.findByRole('link', { name: '3 lançamentos sem categoria' });
    expect(link.getAttribute('href')).toBe('/lancamentos/pendentes');
    await ocioso();
  });

  test('estado vazio mantém o aviso de fixos e oferece Novo lançamento', async () => {
    abrirApp(
      '/mes',
      RESUMO(
        resumoMes({
          receitas: 0,
          despesas: 0,
          saldo: 0,
          porMeio: [],
          porResponsavel: [],
          porCategoria: [],
          aportes: 0,
          fixosPendentes: 1,
        }),
      ),
    );
    expect(await screen.findByText('Nenhum lançamento neste mês.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Novo lançamento' }).length).toBeGreaterThan(0);
    expect(screen.getByText('Fixos ainda não gerados')).toBeTruthy();
    await ocioso();
  });

  test('estado de erro: mensagem e Tentar de novo', async () => {
    abrirApp('/mes', { 'GET /api/v1/mes/resumo': () => respostaJson(500, { code: 'x' }) });
    expect(await screen.findByText('Algo deu errado.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    await ocioso();
  });

  test('HU-17 #1: modo desligado não menciona 50/30/20', async () => {
    abrirApp('/mes', RESUMO());
    await screen.findByText('Saldo do mês');
    const pagina = within(screen.getByRole('main')).getByRole('heading', { level: 1 }).closest('section');
    expect(pagina?.textContent).not.toMatch(/50\/30\/20|Necessidades|Desejos|Poupança/);
    await ocioso();
  });

  test('HU-17 #2/#3/#4: barras role=meter com situação em texto e Não classificado', async () => {
    abrirApp(
      '/mes',
      RESUMO(
        resumoMes({
          orcamento: {
            naoClassificado: 12000,
            grupos: [
              {
                grupo: 'NECESSIDADES',
                percentual: 50,
                limite: 200000,
                consumo: 164000,
                uso: 82,
                situacao: 'ATENCAO',
              },
              {
                grupo: 'DESEJOS',
                percentual: 30,
                limite: 100000,
                consumo: 120000,
                uso: 120,
                situacao: 'EXCEDIDO',
              },
              {
                grupo: 'POUPANCA_DIVIDAS',
                percentual: 20,
                limite: 80000,
                consumo: 8000,
                uso: 10,
                situacao: 'NEUTRO',
              },
            ],
          },
        }),
      ),
    );
    const necessidades = await screen.findByRole('meter', { name: 'Necessidades: 82% do limite' });
    // <meter> nativo: o papel `meter` é implícito e value/min/max são os atributos nativos.
    expect(necessidades.tagName).toBe('METER');
    expect(necessidades.getAttribute('value')).toBe('82');
    expect(necessidades.getAttribute('min')).toBe('0');
    expect(necessidades.getAttribute('max')).toBe('100');
    expect(screen.getAllByRole('meter')).toHaveLength(3);
    expect(screen.getByRole('heading', { name: '50/30/20' })).toBeTruthy();
    const grupo = (nome: string) =>
      screen.getByRole('meter', { name: new RegExp(`^${nome}`) }).closest('li') as HTMLElement;
    expect(within(grupo('Necessidades')).getByText(/Atenção/)).toBeTruthy();
    expect(within(grupo('Necessidades')).getByText('82%')).toBeTruthy();
    expect(within(grupo('Necessidades')).getByText('R$ 1.640,00 de R$ 2.000,00')).toBeTruthy();
    expect(within(grupo('Desejos')).getByText(/Excedido/)).toBeTruthy();
    expect(within(grupo('Poupança e dívidas')).queryByText(/Atenção|Excedido/)).toBeNull();
    expect(screen.getByText('Não classificado R$ 120,00')).toBeTruthy();
    await ocioso();
  });

  test('HU-17 #1: modo desligado não renderiza barras', async () => {
    abrirApp('/mes', RESUMO());
    await screen.findByText('Saldo do mês');
    expect(screen.queryByRole('meter')).toBeNull();
    await ocioso();
  });

  test('revisão final #1: salvar pela folha recarrega o resumo do mês (S-04)', async () => {
    const f = abrirApp('/mes', {
      ...RESUMO(),
      'POST /api/v1/lancamentos': () => respostaJson(201, lancamento()),
    });
    await screen.findByText('Saldo do mês');
    const antes = resumos(f).length;
    const mais = screen.getAllByRole('button', { name: 'Novo lançamento' }).find((b) => b.closest('nav'));
    await act(async () => {
      fireEvent.click(mais as HTMLElement);
      await import('../lancamentos/FolhaLancamento');
      await new Promise((r) => setTimeout(r, 0));
    });
    await screen.findByRole('dialog', { name: 'Novo lançamento' });
    await waitFor(() => expect((screen.getByLabelText('Meio') as HTMLSelectElement).value).toBe('2'));
    await ocioso();
    for (const t of ['4', '5']) fireEvent.click(screen.getByRole('button', { name: t }));
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'Comper' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(resumos(f).length).toBeGreaterThan(antes));
    expect(await screen.findByText('Lançamento salvo.')).toBeTruthy();
    await ocioso();
  });

  test('revisão final #13: ?competencia= inválida cai no mês de hoje', async () => {
    const f = abrirApp('/mes?competencia=2026-13', RESUMO());
    expect(await screen.findByRole('heading', { level: 1, name: 'Dezembro 2026' })).toBeTruthy();
    await ocioso();
    const pedidas = resumos(f).map((c) => new URL(c.url).searchParams.get('competencia'));
    // Só o mês de hoje e o anterior (comparação, RF-MES-07); a competência inválida nunca vai à API.
    expect(pedidas.sort()).toEqual(['2026-11', '2026-12']);
  });

  test('revisão final #13: além de 12 meses à frente não oferece Gerar fixos', async () => {
    abrirApp(
      '/mes?competencia=2028-01',
      RESUMO(resumoMes({ competencia: '2028-01', periodo: 'FUTURO', projecao: null, fixosPendentes: 2 })),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Janeiro 2028' })).toBeTruthy();
    await screen.findByText('Saldo do mês');
    expect(screen.queryByText('Fixos ainda não gerados')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Gerar fixos' })).toBeNull();
    await ocioso();
  });

  test('revisão final #13: 12 meses à frente ainda oferece Gerar fixos', async () => {
    abrirApp(
      '/mes?competencia=2027-12',
      RESUMO(resumoMes({ competencia: '2027-12', periodo: 'FUTURO', projecao: null, fixosPendentes: 2 })),
    );
    expect(await screen.findByText('Fixos ainda não gerados')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Gerar fixos' })).toBeTruthy();
    await ocioso();
  });

  test('revisão final #13: mês só com aporte não é vazio', async () => {
    abrirApp(
      '/mes',
      RESUMO(
        resumoMes({
          receitas: 0,
          despesas: 0,
          fixos: 0,
          variaveis: 0,
          aportes: 50000,
          saldo: -50000,
          porMeio: [],
          porResponsavel: [],
          porCategoria: [],
        }),
      ),
    );
    expect(await screen.findByText('Saldo do mês')).toBeTruthy();
    expect(screen.queryByText('Nenhum lançamento neste mês.')).toBeNull();
    await ocioso();
  });

  test('ajuste Task 12: Ver lançamentos propaga a competência exibida', async () => {
    abrirApp('/mes?competencia=2026-10', RESUMO());
    const link = await screen.findByRole('link', { name: 'Ver lançamentos' });
    expect(link.getAttribute('href')).toBe('/lancamentos?competencia=2026-10');
    await ocioso();
  });
});

describe('PaginaMes (S-04) — reserva do mês (HU-24)', () => {
  test('HU-24 #2: meta percentual com receita 0 explica no cartão (sem receita neste mês)', async () => {
    abrirApp('/mes', RESUMO(resumoMes({ metaReserva: 0, aportes: 0 })));
    const cartao = await screen.findByRole('link', { name: /Reserva do mês/ });
    expect(cartao.textContent).toContain('Meta em % da receita — sem receita neste mês.');
    await ocioso();
  });

  test('com meta: cartão Reserva do mês com realizado de meta e link', async () => {
    abrirApp('/mes', RESUMO(resumoMes({ metaReserva: 50000, aportes: 30000 })));
    expect(await screen.findByText('Reserva do mês')).toBeTruthy();
    expect(screen.getByText('R$ 300,00 de R$ 500,00')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Reserva do mês/ }).getAttribute('href')).toBe('/mais/reserva');
    await ocioso();
  });

  test('sem meta e sem aportes: o cartão não aparece', async () => {
    abrirApp('/mes', RESUMO(resumoMes({ metaReserva: null, aportes: 0 })));
    await screen.findByText('Saldo do mês');
    expect(screen.queryByText('Reserva do mês')).toBeNull();
    await ocioso();
  });

  test('regra 10: com o modo 50/30/20 desligado não há menção', async () => {
    abrirApp('/mes', RESUMO(resumoMes({ metaReserva: 50000, aportes: 30000 })));
    await screen.findByText('Reserva do mês');
    expect(screen.queryByText(/50\/30\/20/)).toBeNull();
    await ocioso();
  });

  test('RF-MES-07: compara com o mês anterior em texto com sinal (não só cor)', async () => {
    const nov = resumoMes({ competencia: '2026-11', receitas: 668250, despesas: 254590, saldo: 413660 });
    abrirApp(
      '/mes',
      porMes(() => respostaJson(200, nov)),
    );
    const bloco = await screen.findByRole('region', { name: 'Em relação a novembro de 2026' });
    expect(within(bloco).getByText('Receitas').parentElement?.textContent).toContain('+R$ 120,00');
    expect(within(bloco).getByText('Despesas').parentElement?.textContent).toContain('−R$ 45,90');
    expect(within(bloco).getByText('Saldo').parentElement?.textContent).toContain('−R$ 334,10');
    await ocioso();
  });

  test('RF-MES-07: mês anterior vazio avisa e não compara', async () => {
    const nov = resumoMes({
      competencia: '2026-11',
      receitas: 0,
      despesas: 0,
      aportes: 0,
      saldo: 0,
      porMeio: [],
    });
    abrirApp(
      '/mes',
      porMes(() => respostaJson(200, nov)),
    );
    expect(await screen.findByText('Sem lançamentos em novembro de 2026.')).toBeTruthy();
    expect(screen.queryByText('Em relação a novembro de 2026')).toBeNull();
    await ocioso();
  });

  test('RF-MES-07: erro na consulta do mês anterior não derruba a tela do mês', async () => {
    abrirApp(
      '/mes',
      porMes(() => respostaJson(500, { title: 'x' })),
    );
    expect(await screen.findByText('R$ 3.802,50')).toBeTruthy();
    await ocioso();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/Em relação a/)).toBeNull();
    expect(screen.queryByText(/Sem lançamentos em/)).toBeNull();
  });

  test('RF-REL-02: Exportar CSV do mês baixa pela API e salva lancamentos-AAAA-MM.csv', async () => {
    const f = abrirApp('/mes', {
      ...porMes(() => respostaJson(200, resumoMes({ competencia: '2026-11' }))),
      'GET /api/v1/lancamentos/exportar': () =>
        new Response('\uFEFFData;\r\n', { status: 200, headers: { 'Content-Type': 'text/csv' } }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Exportar CSV do mês' }));
    await waitFor(() => expect(salvar).toHaveBeenCalledTimes(1));
    expect(salvar.mock.calls[0]?.[1]).toBe('lancamentos-2026-12.csv');
    const url = f.chamadas.find((c) => c.url.includes('/lancamentos/exportar'))?.url ?? '';
    expect(new URL(url).search).toBe('?competencia=2026-12');
    expect(await screen.findByText('Arquivo gerado.')).toBeTruthy();
    await ocioso();
  });

  test('RF-REL-02: o aviso Arquivo gerado some ao trocar de mês (exportar.reset)', async () => {
    abrirApp('/mes', {
      'GET /api/v1/mes/resumo': (req: Request) =>
        respostaJson(
          200,
          resumoMes({ competencia: new URL(req.url).searchParams.get('competencia') ?? '2026-12' }),
        ),
      'GET /api/v1/lancamentos/exportar': () =>
        new Response('\uFEFFData;\r\n', { status: 200, headers: { 'Content-Type': 'text/csv' } }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Exportar CSV do mês' }));
    expect(await screen.findByText('Arquivo gerado.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    await screen.findByRole('heading', { level: 1, name: 'Novembro 2026' });
    await ocioso();
    expect(screen.queryByText('Arquivo gerado.') === null).toBe(true);
  });

  test('RF-REL-02: falha ao exportar mostra alerta', async () => {
    abrirApp('/mes', {
      ...porMes(() => respostaJson(200, resumoMes({ competencia: '2026-11' }))),
      'GET /api/v1/lancamentos/exportar': () => {
        throw new TypeError('rede');
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Exportar CSV do mês' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Algo deu errado.');
    expect(salvar).not.toHaveBeenCalled();
    await ocioso();
  });
});
