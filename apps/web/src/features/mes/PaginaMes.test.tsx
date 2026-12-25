import { afterEach, beforeEach, describe, expect, mock, setSystemTime, test } from 'bun:test';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { respostaJson } from '../../../test/utilitarios';
import { abrirApp, lancamento, ocioso } from '../lancamentos/testes-lancamentos';
import { resumoMes } from './testes-mes';

const salvar = mock((_c: Blob, _n: string) => {});
mock.module('../../lib/salvar-arquivo', () => ({ salvarArquivo: salvar }));
// O mês inicial sai do relógio do aparelho: o mesmo dia do `hoje` de `abrirApp`.
beforeEach(() => {
  salvar.mockClear();
  setSystemTime(new Date('2026-12-07T15:00:00Z'));
});
afterEach(() => {
  setSystemTime();
});

const porMes = (novembro: () => Response, dezembro = resumoMes()) => ({
  'GET /api/v1/mes/resumo': (req: Request) =>
    new URL(req.url).searchParams.get('competencia') === '2026-11' ? novembro() : respostaJson(200, dezembro),
});

const HEROI_ATUAL = 'Em dezembro você ainda pode gastar';
const RESUMO = (r = resumoMes()) => ({ 'GET /api/v1/mes/resumo': () => respostaJson(200, r) });
const resumos = (f: { chamadas: Request[] }) =>
  f.chamadas.filter((c) => c.method === 'GET' && new URL(c.url).pathname === '/api/v1/mes/resumo');

describe('PaginaMes (S-04)', () => {
  test('atalhos: Ver lançamentos e Novo lançamento', async () => {
    abrirApp('/mes', RESUMO());
    const link = await screen.findByRole('link', { name: 'Ver lançamentos' });
    expect(link.getAttribute('href')).toBe('/lancamentos?competencia=2026-12');
    // S-04: o botão de página some fora do estado vazio; vale o "+" da barra inferior.
    const principal = screen.getAllByRole('button', { name: 'Novo lançamento' })[0] as HTMLElement;
    await act(async () => {
      fireEvent.click(principal);
      await import('../lancamentos/FolhaLancamento');
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(await screen.findByRole('dialog', { name: 'Novo lançamento' })).toBeTruthy();
    await ocioso();
  });

  test('RNF-14: pede o resumo sem esperar os padrões', async () => {
    let liberar = () => {};
    const espera = new Promise<void>((r) => {
      liberar = r;
    });
    const f = abrirApp('/mes', {
      ...RESUMO(),
      'GET /api/v1/lancamentos/padroes': async () => {
        await espera;
        return respostaJson(200, { meioPagamentoId: 2, responsavelId: 1, hoje: '2026-12-07' });
      },
    });
    await waitFor(() => expect(resumos(f).length).toBeGreaterThan(0));
    // Sem o `hoje` do servidor o herói não pode ser calculado: a tela segue no esqueleto.
    expect(screen.queryByText(HEROI_ATUAL)).toBeNull();
    liberar();
    expect(await screen.findByText(HEROI_ATUAL)).toBeTruthy();
    await ocioso();
  });

  test('RNF-14: aparelho com o mês errado: vale o `hoje` do servidor', async () => {
    setSystemTime(new Date('2027-01-15T15:00:00Z'));
    abrirApp('/mes', RESUMO());
    expect(await screen.findByText(HEROI_ATUAL)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'dezembro de 2026' })).toBeTruthy();
    await ocioso();
  });

  test('HU-16 #1: título, herói, ritmo e projeção', async () => {
    abrirApp('/mes', RESUMO());
    expect(await screen.findByRole('heading', { level: 1, name: 'dezembro de 2026' })).toBeTruthy();
    expect(await screen.findByText('Em dezembro você ainda pode gastar')).toBeTruthy();
    expect(screen.getByText('R$ 3.802,50')).toBeTruthy();
    const heroiMes = heroi(/Em dezembro/);
    expect(within(heroiMes).getByText('Ritmo atual').parentElement?.textContent).toContain('R$ 94,40');
    expect(within(heroiMes).getByText(/No ritmo atual a projeção é R\$ 4\.426,40/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Configurações' })).toBeTruthy();
    await ocioso();
  });

  test('HU-16 #2/#3: totais por cartão, responsável e categoria são links para a lista filtrada', async () => {
    abrirApp('/mes', RESUMO());
    const cartao = await screen.findByRole('link', { name: 'C6 crédito R$ 949,06' });
    expect(cartao.getAttribute('href')).toBe('/lancamentos?competencia=2026-12&meioId=3');
    fireEvent.click(screen.getByRole('tab', { name: 'Por responsável' }));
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
    await screen.findByRole('link', { name: /^C6 crédito/ });
    fireEvent.click(screen.getByRole('tab', { name: 'Por responsável' }));
    const link = screen.getByRole('link', { name: /A receber/ });
    expect(link.textContent).toContain('R$ 82,90');
    expect(link.getAttribute('href')).toBe('/mais/a-receber');
    await ocioso();
  });

  test('HU-16 #4: sem a receber, a linha não aparece', async () => {
    abrirApp('/mes', RESUMO(resumoMes({ aReceber: 0 })));
    await screen.findByText(HEROI_ATUAL);
    fireEvent.click(screen.getByRole('tab', { name: 'Por responsável' }));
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
    await screen.findByText(/No ritmo atual a projeção é/);
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'novembro de 2026' })).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(/No ritmo atual a projeção é/)).toBeNull());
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
    // Fluxo longo (gerar, confirmar, recarregar): sob carga passava de 5 s no `bun test` da raiz, onde o
    // `timeout` do bunfig.toml não vale; o script do web usa --timeout 20000.
  }, 20000);

  test('HU-14 #1: sem fixos pendentes não há aviso', async () => {
    abrirApp('/mes', RESUMO());
    await screen.findByText(HEROI_ATUAL);
    expect(screen.queryByText('Fixos ainda não gerados')).toBeNull();
    expect(screen.queryByText('A projeção não inclui os fixos ainda não gerados.')).toBeNull();
    await ocioso();
  });

  test('lançamentos sem categoria: link para pendentes', async () => {
    abrirApp('/mes', RESUMO(resumoMes({ pendentesClassificacao: 3 })));
    const link = await screen.findByRole('link', { name: /^3 lançamentos sem categoria/ });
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
    expect(await screen.findByText(/Nada lançado em dezembro ainda\. Comece pela sua renda/)).toBeTruthy();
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
    await screen.findByText(HEROI_ATUAL);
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
    await screen.findByText(HEROI_ATUAL);
    expect(screen.queryByRole('meter')).toBeNull();
    await ocioso();
  });

  test('revisão final #1: salvar pela folha recarrega o resumo do mês (S-04)', async () => {
    const f = abrirApp('/mes', {
      ...RESUMO(),
      'POST /api/v1/lancamentos': () => respostaJson(201, lancamento()),
    });
    await screen.findByText(HEROI_ATUAL);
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
    expect(await screen.findByRole('heading', { level: 1, name: 'dezembro de 2026' })).toBeTruthy();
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
    expect(await screen.findByRole('heading', { level: 1, name: 'janeiro de 2028' })).toBeTruthy();
    expect(await screen.findByText('Previsto para janeiro')).toBeTruthy();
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
    expect(await screen.findByText('Em dezembro você passou do orçamento em')).toBeTruthy();
    expect(screen.queryByText(/Nada lançado em dezembro ainda/)).toBeNull();
    await ocioso();
  });

  test('ajuste Task 12: Ver lançamentos propaga a competência exibida', async () => {
    abrirApp('/mes?competencia=2026-10', RESUMO());
    const link = await screen.findByRole('link', { name: 'Ver lançamentos' });
    expect(link.getAttribute('href')).toBe('/lancamentos?competencia=2026-10');
    await ocioso();
  });
});

// Hoje de 2026-12-17: dezembro tem 15 dias restantes contando hoje (RN-MES-07).
const HOJE_17 = {
  'GET /api/v1/lancamentos/padroes': () =>
    respostaJson(200, { meioPagamentoId: 2, responsavelId: 1, hoje: '2026-12-17' }),
};
const heroi = (nome: RegExp | string) => screen.getByRole('region', { name: nome });

describe('PaginaMes (S-04) — herói e calendário (RN-MES-07, RN-MES-08)', () => {
  test('RN-MES-07: herói do mês atual com disponível, dias e por dia', async () => {
    abrirApp('/mes', { ...HOJE_17, ...RESUMO(resumoMes({ saldo: 153210 })) });
    expect(await screen.findByText('Em dezembro você ainda pode gastar')).toBeTruthy();
    expect(screen.getByText('R$ 1.532,10')).toBeTruthy();
    expect(screen.getByText('15 dias restantes, contando hoje')).toBeTruthy();
    expect(screen.getByText('R$ 102,14')).toBeTruthy();
    expect(screen.getByText('por dia')).toBeTruthy();
    await ocioso();
  });

  test('RN-MES-07 (foco 1): saldo negativo diz que passou do orçamento, sem tanque', async () => {
    abrirApp('/mes', { ...HOJE_17, ...RESUMO(resumoMes({ saldo: -5000 })) });
    expect(await screen.findByText('Em dezembro você passou do orçamento em')).toBeTruthy();
    expect(screen.getByText('R$ 50,00')).toBeTruthy();
    expect(screen.queryByText(/dias restantes/)).toBeNull();
    expect(screen.queryByText('por dia')).toBeNull();
    await ocioso();
  });

  test('RN-MES-07: mês passado com sobra e com falta', async () => {
    abrirApp('/mes?competencia=2026-11', {
      ...HOJE_17,
      ...RESUMO(resumoMes({ competencia: '2026-11', periodo: 'PASSADO', saldo: 12000, projecao: null })),
    });
    expect(await screen.findByText('Em novembro sobraram')).toBeTruthy();
    expect(screen.queryByText(/dias restantes/)).toBeNull();
    await ocioso();
  });

  test('RN-MES-07: mês passado com falta', async () => {
    abrirApp('/mes?competencia=2026-11', {
      ...HOJE_17,
      ...RESUMO(resumoMes({ competencia: '2026-11', periodo: 'PASSADO', saldo: -12000, projecao: null })),
    });
    expect(await screen.findByText('Em novembro faltaram')).toBeTruthy();
    expect(screen.getByText('R$ 120,00')).toBeTruthy();
    await ocioso();
  });

  test('RN-MES-07: ritmo acima do limite em texto', async () => {
    abrirApp('/mes', { ...HOJE_17, ...RESUMO(resumoMes({ saldo: 153210, gastoPorDia: 25400 })) });
    await screen.findByText('Em dezembro você ainda pode gastar');
    expect(within(heroi(/Em dezembro você ainda pode gastar/)).getByText('Acima do limite')).toBeTruthy();
    expect(within(heroi(/Em dezembro/)).getByText('Ritmo atual')).toBeTruthy();
    await ocioso();
  });

  test('RN-MES-07: ritmo dentro do limite não diz acima', async () => {
    abrirApp('/mes', { ...HOJE_17, ...RESUMO(resumoMes({ saldo: 153210, gastoPorDia: 5000 })) });
    await screen.findByText('Em dezembro você ainda pode gastar');
    expect(within(heroi(/Em dezembro/)).queryByText('Acima do limite')).toBeNull();
    await ocioso();
  });

  test('RN-MES-07: leitura do mês com uso da renda e projeção acima da receita', async () => {
    abrirApp('/mes', { ...HOJE_17, ...RESUMO(resumoMes({ saldo: 153210, projecao: 700000 })) });
    await screen.findByText('Em dezembro você ainda pode gastar');
    expect(
      within(heroi(/Em dezembro/)).getByText(/Você já usou 44% da renda e o mês está em 55%\./),
    ).toBeTruthy();
    expect(
      within(heroi(/Em dezembro/)).getByText(/projeção é R\$ 7\.000,00, acima da receita de R\$ 6\.802,50/),
    ).toBeTruthy();
    await ocioso();
  });

  test('RN-MES-07 (foco 2): receita zero não mostra uso da renda', async () => {
    abrirApp('/mes', { ...HOJE_17, ...RESUMO(resumoMes({ receitas: 0, saldo: -250000, projecao: 300000 })) });
    await screen.findByText('Em dezembro você passou do orçamento em');
    expect(screen.queryByText(/da renda/)).toBeNull();
    expect(screen.queryByText(/acima da receita/)).toBeNull();
    await ocioso();
  });

  test('RN-MES-08: calendário anuncia a situação do dia', async () => {
    abrirApp('/mes', {
      ...HOJE_17,
      ...RESUMO(
        resumoMes({
          gastoDiario: [
            { dia: 2, total: 20000 },
            { dia: 3, total: 1000 },
          ],
        }),
      ),
    });
    const lista = await screen.findByRole('list', { name: 'Calendário do mês' });
    expect(lista.textContent).toContain('2 de dezembro: R$ 200,00, acima do limite');
    expect(lista.textContent).toContain('3 de dezembro: R$ 10,00, dentro do limite');
    expect(lista.textContent).toContain('4 de dezembro: R$ 0,00, sem gastos');
    expect(lista.textContent).toContain('17 de dezembro, hoje:');
    expect(lista.textContent).toContain('20 de dezembro');
    expect(screen.getByText('limite R$ 164,59/dia')).toBeTruthy();
    await ocioso();
  });

  test('RN-MES-08 (foco 2): sem receita os dias com gasto ficam neutros', async () => {
    abrirApp('/mes', {
      ...HOJE_17,
      ...RESUMO(resumoMes({ receitas: 0, gastoDiario: [{ dia: 2, total: 20000 }] })),
    });
    const lista = await screen.findByRole('list', { name: 'Calendário do mês' });
    expect(lista.textContent).toContain('2 de dezembro: R$ 200,00');
    expect(lista.textContent).not.toContain('acima do limite');
    expect(screen.queryByText(/^limite /)).toBeNull();
    await ocioso();
  });

  test('S-04: Por responsável fica na segunda aba', async () => {
    abrirApp('/mes', RESUMO(resumoMes({ aReceber: 8290 })));
    await screen.findByRole('link', { name: /^C6 crédito/ });
    expect(screen.queryByRole('link', { name: /^Mãe/ })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Por responsável' }));
    expect(screen.getByRole('link', { name: /^Mãe/ }).getAttribute('href')).toBe(
      '/lancamentos?competencia=2026-12&responsavelId=4',
    );
    expect(screen.getByRole('link', { name: /A receber/ }).getAttribute('href')).toBe('/mais/a-receber');
    expect(screen.queryByRole('link', { name: /^C6 crédito/ })).toBeNull();
    await ocioso();
  });

  test('S-04: Para onde foi usa ícone de etiqueta e de sem categoria', async () => {
    abrirApp('/mes', RESUMO());
    const mercado = await screen.findByRole('link', { name: /^Mercado/ });
    // Ícone da categoria (etiqueta) além do chevron do link.
    expect(mercado.querySelectorAll('svg').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('heading', { name: 'Para onde foi' })).toBeTruthy();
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
    await screen.findByText(HEROI_ATUAL);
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
    expect(within(bloco).getByText('R$ 45,90 a menos em despesas')).toBeTruthy();
    expect(within(bloco).getByText('vs novembro')).toBeTruthy();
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
    await screen.findByRole('heading', { level: 1, name: 'novembro de 2026' });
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
