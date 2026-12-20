import { describe, expect, test } from 'bun:test';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, corpoDe, ocioso } from '../lancamentos/testes-lancamentos';
import { conferenciaComItens, itemFatura, lancamentoNaFatura } from './testes-faturas';

const DIVERGENTE = itemFatura({
  id: 2,
  ordem: 2,
  data: '2026-12-09',
  descricao: 'DROGARIA',
  valor: 1250,
  status: 'DIVERGENTE',
  lancamento: lancamentoNaFatura(),
  diferencaValor: 500,
  diferencaDias: 0,
});
const SO_FATURA = itemFatura({
  id: 3,
  ordem: 3,
  data: '2026-12-11',
  descricao: 'FOOD TO SAVE',
  valor: 2051,
  status: 'SO_NA_FATURA',
});
const PROVAVEL = itemFatura({
  id: 4,
  ordem: 4,
  descricao: 'MERCADO',
  valor: 3000,
  status: 'PROVAVEL',
  lancamento: lancamentoNaFatura({ id: 41, estabelecimento: 'Mercado', valor: 3000 }),
  diferencaValor: 0,
});
const IGNORADOS = [
  itemFatura({ id: 5, ordem: 5, descricao: 'TARIFA A', status: 'IGNORADO' }),
  itemFatura({ id: 6, ordem: 6, descricao: 'TARIFA B', status: 'IGNORADO' }),
];

const COMPLETA = () =>
  conferenciaComItens(
    [itemFatura(), DIVERGENTE, SO_FATURA, ...IGNORADOS],
    {},
    { totalFatura: 7891, totalLancado: 5340, diferenca: 2551 },
  );

const rotaGet = (c: () => unknown) => ({ 'GET /api/v1/faturas/9': () => respostaJson(200, c()) });

describe('PaginaConferencia (S-12)', () => {
  test('HU-19 #7: totais, chips com contagem e alerta da soma', async () => {
    const conf = COMPLETA();
    conf.fatura.diferencaExtracao = 109;
    abrirApp(
      '/faturas/9',
      rotaGet(() => conf),
    );
    expect(await screen.findByRole('heading', { name: 'Fatura C6 crédito · 12/2026' })).toBeTruthy();
    expect(screen.getByText('Total da fatura').nextElementSibling?.textContent).toBe('R$ 78,91');
    expect(screen.getByText('Total lançado').nextElementSibling?.textContent).toBe('R$ 53,40');
    expect(screen.getByText('Diferença').nextElementSibling?.textContent).toBe('R$ 25,51');
    for (const nome of ['Conferido 1', 'Divergente 1', 'Só na fatura 1', 'Ignorado 2']) {
      expect(screen.getByRole('button', { name: nome })).toBeTruthy();
    }
    expect(screen.queryByRole('button', { name: /^Provável/ })).toBeNull();
    expect(screen.getByText('A soma dos itens difere do total da fatura em R$ 1,09.')).toBeTruthy();
    expect(screen.getByText('Em conferência')).toBeTruthy();
    await ocioso();
  });

  test('chip Divergente filtra a lista e mostra No app e a diferença', async () => {
    abrirApp('/faturas/9', rotaGet(COMPLETA));
    await screen.findByText('FOOD TO SAVE');
    const chip = screen.getByRole('button', { name: 'Divergente 1' });
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('DROGARIA')).toBeTruthy();
    expect(screen.queryByText('FOOD TO SAVE')).toBeNull();
    expect(screen.getByText('No app: Drogaria R$ 7,50')).toBeTruthy();
    expect(screen.getByText('Diferença de R$ 5,00')).toBeTruthy();
    await ocioso();
  });

  test('HU-20 #1: Confirmar envia CONFIRMAR e o topo muda sem novo GET', async () => {
    const antes = conferenciaComItens([PROVAVEL], {}, { totalLancado: 0, diferenca: 3000 });
    const depois = conferenciaComItens(
      [{ ...PROVAVEL, status: 'CONFERIDO', decisaoUsuario: true }],
      {},
      {
        totalLancado: 3000,
        diferenca: 0,
      },
    );
    const f = abrirApp('/faturas/9', {
      ...rotaGet(() => antes),
      'PATCH /api/v1/faturas/9/itens/4': () => respostaJson(200, depois),
    });
    await screen.findByText('MERCADO');
    expect(screen.getByRole('button', { name: 'Provável 1' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    });
    await ocioso();
    const patch = f.chamadas.find((c) => c.method === 'PATCH');
    expect(await corpoDe(patch)).toEqual({ acao: 'CONFIRMAR' });
    expect(screen.queryByRole('button', { name: /^Provável/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Conferido 1' })).toBeTruthy();
    expect(screen.getByText('Diferença').nextElementSibling?.textContent).toBe('R$ 0,00');
    expect(f.chamadas.filter((c) => c.method === 'GET' && c.url.endsWith('/faturas/9')).length).toBe(1);
  });

  test('HU-20 #2: Criar lançamento abre a folha, grava e devolve o foco ao item', async () => {
    const depois = conferenciaComItens([{ ...SO_FATURA, status: 'CONFERIDO', decisaoUsuario: true }]);
    const f = abrirApp('/faturas/9', {
      ...rotaGet(() => conferenciaComItens([SO_FATURA])),
      'PATCH /api/v1/faturas/9/itens/3': () => respostaJson(200, depois),
    });
    await screen.findByText('FOOD TO SAVE');
    fireEvent.click(screen.getByRole('button', { name: 'Criar lançamento' }));
    const folha = await screen.findByRole('dialog', { name: 'Criar lançamento' });
    expect(within(folha).getByText('R$ 20,51')).toBeTruthy();
    expect(within(folha).getByText('11/12/2026')).toBeTruthy();
    const est = within(folha).getByLabelText('Estabelecimento') as HTMLInputElement;
    expect(est.value).toBe('FOOD TO SAVE');
    await waitFor(() => expect(document.activeElement).toBe(est));
    // 50/30/20 desligado: nenhuma menção
    expect(within(folha).queryByText(/Necessidades/)).toBeNull();
    await waitFor(() => expect((within(folha).getByLabelText('Quem') as HTMLSelectElement).value).toBe('1'));
    await act(async () => {
      fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }));
    });
    expect(await screen.findByText('Lançamento criado e conferido.')).toBeTruthy();
    await ocioso();
    expect(await corpoDe(f.chamadas.find((c) => c.method === 'PATCH'))).toEqual({
      acao: 'CRIAR_LANCAMENTO',
      responsavelId: 1,
      categoriaId: null,
      estabelecimento: 'FOOD TO SAVE',
      observacao: null,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement?.getAttribute('data-item-fatura')).toBe('3'));
  });

  test('HU-20 #3: Ajustar lançamento envia VALOR e DATA', async () => {
    const f = abrirApp('/faturas/9', {
      ...rotaGet(() => conferenciaComItens([DIVERGENTE])),
      'PATCH /api/v1/faturas/9/itens/2': () =>
        respostaJson(200, conferenciaComItens([{ ...DIVERGENTE, status: 'CONFERIDO' }])),
    });
    await screen.findByText('DROGARIA');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ajustar lançamento' }));
    });
    await ocioso();
    expect(await corpoDe(f.chamadas.find((c) => c.method === 'PATCH'))).toEqual({
      acao: 'AJUSTAR',
      campos: ['VALOR'],
    });
  });

  test('HU-20 #3: Ajustar envia DATA também quando a data difere', async () => {
    const item = { ...DIVERGENTE, diferencaDias: 2 };
    const f = abrirApp('/faturas/9', {
      ...rotaGet(() => conferenciaComItens([item])),
      'PATCH /api/v1/faturas/9/itens/2': () =>
        respostaJson(200, conferenciaComItens([{ ...item, status: 'CONFERIDO' }])),
    });
    await screen.findByText('DROGARIA');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ajustar lançamento' }));
    });
    await ocioso();
    expect((await corpoDe(f.chamadas.find((c) => c.method === 'PATCH'))).campos).toEqual(['VALOR', 'DATA']);
  });

  test('foco: depois de Confirmar o foco fica no item', async () => {
    abrirApp('/faturas/9', {
      ...rotaGet(() => conferenciaComItens([PROVAVEL])),
      'PATCH /api/v1/faturas/9/itens/4': () =>
        respostaJson(200, conferenciaComItens([{ ...PROVAVEL, status: 'CONFERIDO' }])),
    });
    await screen.findByText('MERCADO');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    });
    await ocioso();
    await waitFor(() => expect(document.activeElement?.getAttribute('data-item-fatura')).toBe('4'));
  });

  test('foco: se o item saiu do filtro, o foco vai para o chip ativo', async () => {
    const outro = { ...SO_FATURA, id: 7, ordem: 7, descricao: 'OUTRO' };
    abrirApp('/faturas/9', {
      ...rotaGet(() => conferenciaComItens([SO_FATURA, outro])),
      'PATCH /api/v1/faturas/9/itens/3': () =>
        respostaJson(200, conferenciaComItens([{ ...SO_FATURA, status: 'IGNORADO' }, outro])),
    });
    await screen.findByText('FOOD TO SAVE');
    fireEvent.click(screen.getByRole('button', { name: 'Só na fatura 2' }));
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Ignorar' })[0] as HTMLElement);
    });
    await ocioso();
    await waitFor(() => expect((document.activeElement as HTMLElement).textContent).toBe('Só na fatura 1'));
  });

  test('fatura sem itens: mensagem própria', async () => {
    abrirApp(
      '/faturas/9',
      rotaGet(() => conferenciaComItens([])),
    );
    expect(await screen.findByText('Esta fatura não tem itens.')).toBeTruthy();
    await ocioso();
  });

  test('HU-21: mover o último lançamento devolve o foco ao título', async () => {
    let moveu = false;
    abrirApp('/faturas/9', {
      'GET /api/v1/faturas/9': () =>
        respostaJson(
          200,
          conferenciaComItens([itemFatura()], { naoApareceram: moveu ? [] : [lancamentoNaFatura()] }),
        ),
      'PUT /api/v1/lancamentos/40/competencia': () => {
        moveu = true;
        return respostaJson(200, {});
      },
    });
    await screen.findByText('COMPER');
    fireEvent.click(screen.getByRole('button', { name: 'Não apareceu na fatura (1)' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Mover para a próxima fatura' }));
    });
    await ocioso();
    await waitFor(() => expect(document.activeElement?.tagName).toBe('H1'));
  });

  test('HU-20 #2: 409 ao criar o lançamento fica em alerta e a folha continua aberta', async () => {
    abrirApp('/faturas/9', {
      ...rotaGet(() => conferenciaComItens([SO_FATURA])),
      'PATCH /api/v1/faturas/9/itens/3': () =>
        respostaProblema(409, 'FATURA_JA_FECHADA', 'Esta fatura está fechada. Reabra para alterar.'),
    });
    await screen.findByText('FOOD TO SAVE');
    fireEvent.click(screen.getByRole('button', { name: 'Criar lançamento' }));
    const folha = await screen.findByRole('dialog', { name: 'Criar lançamento' });
    await waitFor(() => expect((within(folha).getByLabelText('Quem') as HTMLSelectElement).value).toBe('1'));
    await act(async () => {
      fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }));
    });
    expect((await within(folha).findByRole('alert')).textContent).toContain('Esta fatura está fechada');
    await ocioso();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  test('HU-20 #2: erro ao carregar responsáveis oferece Tentar de novo na folha', async () => {
    abrirApp('/faturas/9', {
      ...rotaGet(() => conferenciaComItens([SO_FATURA])),
      'GET /api/v1/responsaveis': () => respostaProblema(500, 'ERRO_INTERNO', 'Falha.'),
    });
    await screen.findByText('FOOD TO SAVE');
    fireEvent.click(screen.getByRole('button', { name: 'Criar lançamento' }));
    const folha = await screen.findByRole('dialog', { name: 'Criar lançamento' });
    expect(await within(folha).findByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    expect((within(folha).getByRole('button', { name: 'Salvar' }) as HTMLButtonElement).disabled).toBe(true);
    await ocioso();
  });

  test('HU-20 #4: Ignorar avisa e Desfazer reverte', async () => {
    const f = abrirApp('/faturas/9', {
      ...rotaGet(() => conferenciaComItens([SO_FATURA])),
      'PATCH /api/v1/faturas/9/itens/3': async (req) => {
        const { acao } = (await req.clone().json()) as { acao: string };
        return respostaJson(
          200,
          conferenciaComItens([{ ...SO_FATURA, status: acao === 'IGNORAR' ? 'IGNORADO' : 'SO_NA_FATURA' }]),
        );
      },
    });
    await screen.findByText('FOOD TO SAVE');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ignorar' }));
    });
    expect(await screen.findByText('Item ignorado.')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
    });
    await ocioso();
    const corpos = await Promise.all(f.chamadas.filter((c) => c.method === 'PATCH').map(corpoDe));
    expect(corpos.map((c) => c.acao)).toEqual(['IGNORAR', 'DESFAZER']);
    await waitFor(() => expect(screen.queryByText('Item ignorado.')).toBeNull());
    expect(screen.getByRole('button', { name: 'Criar lançamento' })).toBeTruthy();
  });

  test('HU-21 #1/#2: lançamento que não apareceu: Mover para a próxima fatura e Editar', async () => {
    const naoApareceu = lancamentoNaFatura({ id: 40, estabelecimento: 'Padaria', valor: 1800 });
    let moveu = false;
    const f = abrirApp('/faturas/9', {
      'GET /api/v1/faturas/9': () =>
        respostaJson(200, conferenciaComItens([itemFatura()], { naoApareceram: moveu ? [] : [naoApareceu] })),
      'PUT /api/v1/lancamentos/40/competencia': () => {
        moveu = true;
        return respostaJson(200, {});
      },
    });
    await screen.findByText('COMPER');
    fireEvent.click(screen.getByRole('button', { name: 'Não apareceu na fatura (1)' }));
    expect(screen.getByText('Padaria')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Editar' }).getAttribute('href')).toBe('/lancamentos/40');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Mover para a próxima fatura' }));
    });
    await ocioso();
    const put = f.chamadas.find((c) => c.method === 'PUT');
    expect(await corpoDe(put)).toEqual({ competencia: '2027-01' });
    await waitFor(() => expect(screen.queryByText('Padaria')).toBeNull());
    expect(screen.queryByRole('button', { name: /Não apareceu/ })).toBeNull();
  });

  test('fatura fechada: só leitura, com o status em texto', async () => {
    abrirApp(
      '/faturas/9',
      rotaGet(() => conferenciaComItens([DIVERGENTE, SO_FATURA], {}, { status: 'FECHADA' })),
    );
    await screen.findByText('FOOD TO SAVE');
    expect(screen.getByText('Fechada')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Criar lançamento' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ignorar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Refazer a conferência' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Excluir fatura' })).toBeNull();
    await ocioso();
  });

  test('Excluir fatura: confirmação inline, DELETE, volta para /faturas e anuncia', async () => {
    const f = abrirApp('/faturas/9', {
      ...rotaGet(() => conferenciaComItens([SO_FATURA])),
      'DELETE /api/v1/faturas/9': () => respostaJson(204),
      'GET /api/v1/faturas': () => respostaJson(200, { itens: [] }),
    });
    await screen.findByText('FOOD TO SAVE');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Excluir fatura' }));
    });
    expect(
      screen.getByText('Excluir esta fatura? Os itens importados serão apagados; os lançamentos continuam.'),
    ).toBeTruthy();
    // T2-O1 CA-09 (C-03): ConfirmarAcao abre com o foco no Cancelar, o botão seguro.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancelar' }));
    // Cancelar devolve o foco ao botão, sem DELETE.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Excluir fatura' }));
    expect(f.chamadas.some((c) => c.method === 'DELETE')).toBe(false);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Excluir fatura' }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    });
    expect(await screen.findByRole('heading', { name: 'Faturas' })).toBeTruthy();
    expect(f.chamadas.some((c) => c.method === 'DELETE' && c.url.endsWith('/faturas/9'))).toBe(true);
    expect(await screen.findByText('Fatura excluída.')).toBeTruthy();
    await ocioso();
  });

  test('Excluir fatura: erro fica em alerta e a confirmação continua', async () => {
    abrirApp('/faturas/9', {
      ...rotaGet(() => conferenciaComItens([SO_FATURA])),
      'DELETE /api/v1/faturas/9': () =>
        respostaProblema(409, 'FATURA_JA_FECHADA', 'Esta fatura está fechada. Reabra para alterar.'),
    });
    await screen.findByText('FOOD TO SAVE');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Excluir fatura' }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    });
    expect(await screen.findByText('Esta fatura está fechada. Reabra para alterar.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Excluir' })).toBeTruthy();
    await ocioso();
  });

  test('crédito: valor com sinal e texto, não só cor', async () => {
    abrirApp(
      '/faturas/9',
      rotaGet(() =>
        conferenciaComItens([itemFatura({ descricao: 'ESTORNO LOJA', valor: -1000, categoria: 'ESTORNO' })]),
      ),
    );
    await screen.findByText('ESTORNO LOJA');
    expect(screen.getByText('−R$ 10,00')).toBeTruthy();
    expect(screen.getByText('Crédito')).toBeTruthy();
    await ocioso();
  });

  test('Refazer a conferência chama o reprocessamento', async () => {
    const f = abrirApp('/faturas/9', {
      ...rotaGet(() => conferenciaComItens([SO_FATURA])),
      'POST /api/v1/faturas/9/reprocessar': () => respostaJson(200, conferenciaComItens([SO_FATURA])),
    });
    await screen.findByText('FOOD TO SAVE');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Refazer a conferência' }));
    });
    await ocioso();
    expect(f.chamadas.some((c) => c.method === 'POST' && c.url.endsWith('/reprocessar'))).toBe(true);
  });

  test('estados: carregando, 404 e 500', async () => {
    abrirApp('/faturas/9', {
      'GET /api/v1/faturas/9': () =>
        respostaProblema(404, 'RECURSO_NAO_ENCONTRADO', 'Fatura não encontrada.'),
    });
    expect(await screen.findByText('Fatura não encontrada.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voltar para Faturas' }).getAttribute('href')).toBe('/faturas');
    await ocioso();
  });

  test('carregando e erro 500 com Tentar de novo', async () => {
    abrirApp('/faturas/9', {
      'GET /api/v1/faturas/9': () => respostaProblema(500, 'ERRO_INTERNO', 'Falha.'),
    });
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    await ocioso();
  });

  describe('fechar e reabrir (HU-22)', () => {
    const FECHADA_EM = '2026-12-20T15:00:00Z';
    const posts = (f: { chamadas: Request[] }) => f.chamadas.filter((c) => c.method === 'POST');

    test('HU-22 #3: com pendência, Fechar fatura fica aria-disabled e lista o que falta, sem POST', async () => {
      const f = abrirApp(
        '/faturas/9',
        rotaGet(() =>
          conferenciaComItens([PROVAVEL], {}, { totalFatura: 3000, totalLancado: 3000, diferenca: 0 }),
        ),
      );
      await screen.findByText('MERCADO');
      const botao = screen.getByRole('button', { name: 'Fechar fatura' });
      expect(botao.getAttribute('aria-disabled')).toBe('true');
      fireEvent.click(botao);
      expect(screen.getByText('Ainda falta resolver:')).toBeTruthy();
      expect(screen.getByText('Provável: 1')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Confirmar fechamento' })).toBeNull();
      expect(posts(f)).toHaveLength(0);
      await ocioso();
    });

    test('HU-22 #3: "Ainda falta resolver" acompanha as contagens atuais depois de resolver um item', async () => {
      abrirApp('/faturas/9', {
        ...rotaGet(() =>
          conferenciaComItens(
            [PROVAVEL, SO_FATURA],
            {},
            { totalFatura: 5051, totalLancado: 3000, diferenca: 2051 },
          ),
        ),
        'PATCH /api/v1/faturas/9/itens/4': () =>
          respostaJson(
            200,
            conferenciaComItens(
              [{ ...PROVAVEL, status: 'CONFERIDO', decisaoUsuario: true }, SO_FATURA],
              {},
              { totalFatura: 5051, totalLancado: 3000, diferenca: 2051 },
            ),
          ),
      });
      await screen.findByText('MERCADO');
      fireEvent.click(screen.getByRole('button', { name: 'Fechar fatura' }));
      expect(screen.getByText('Provável: 1')).toBeTruthy();
      expect(screen.getByText('Só na fatura: 1')).toBeTruthy();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
      });
      await ocioso();
      expect(screen.queryByText('Provável: 1')).toBeNull();
      expect(screen.getByText('Só na fatura: 1')).toBeTruthy();
      await ocioso();
    });

    test('HU-22 #3: 409 FATURA_COM_PENDENCIAS mostra a lista vinda da API', async () => {
      abrirApp('/faturas/9', {
        ...rotaGet(() =>
          conferenciaComItens([itemFatura()], {}, { totalFatura: 4590, totalLancado: 4590, diferenca: 0 }),
        ),
        'POST /api/v1/faturas/9/fechar': () =>
          respostaProblema(409, 'FATURA_COM_PENDENCIAS', 'Resolva os itens pendentes antes de fechar.', {
            pendencias: [{ status: 'DIVERGENTE', quantidade: 2 }],
          }),
      });
      await screen.findByText('COMPER');
      fireEvent.click(screen.getByRole('button', { name: 'Fechar fatura' }));
      await act(async () => {
        fireEvent.click(await screen.findByRole('button', { name: 'Confirmar fechamento' }));
      });
      expect(await screen.findByText('Ainda falta resolver:')).toBeTruthy();
      expect(screen.getByText('Divergente: 2')).toBeTruthy();
      await ocioso();
    });

    test('HU-22 #1: sem pendências e diferença 0, fecha com nota nula e mostra Fechada em', async () => {
      const aberta = conferenciaComItens(
        [itemFatura()],
        {},
        { totalFatura: 4590, totalLancado: 4590, diferenca: 0 },
      );
      const fechada = conferenciaComItens(
        [itemFatura()],
        {},
        { totalFatura: 4590, totalLancado: 4590, diferenca: 0, status: 'FECHADA', fechadaEm: FECHADA_EM },
      );
      const f = abrirApp('/faturas/9', {
        ...rotaGet(() => aberta),
        'POST /api/v1/faturas/9/fechar': () => respostaJson(200, fechada),
      });
      await screen.findByText('COMPER');
      const botao = screen.getByRole('button', { name: 'Fechar fatura' });
      expect(botao.getAttribute('aria-disabled')).toBeNull();
      fireEvent.click(botao);
      expect(screen.getByText('Resumo final')).toBeTruthy();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar fechamento' }));
      });
      expect(await screen.findByText('Fechada em 20/12/2026')).toBeTruthy();
      await ocioso();
      expect(await corpoDe(posts(f)[0])).toEqual({ nota: null });
      expect(screen.getByRole('button', { name: 'Reabrir fatura' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Fechar fatura' })).toBeNull();
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Reabrir fatura' })),
      );
    });

    test('T2-O1 CA-09: reabrir pede confirmação (foco no Cancelar); cancelar não reabre, confirmar reabre', async () => {
      const fechada = conferenciaComItens(
        [itemFatura()],
        {},
        { totalFatura: 4590, totalLancado: 4590, diferenca: 0, status: 'FECHADA', fechadaEm: FECHADA_EM },
      );
      const aberta = conferenciaComItens(
        [itemFatura()],
        {},
        { totalFatura: 4590, totalLancado: 4590, diferenca: 0 },
      );
      const f = abrirApp('/faturas/9', {
        ...rotaGet(() => fechada),
        'POST /api/v1/faturas/9/reabrir': () => respostaJson(200, aberta),
      });
      await screen.findByText('COMPER');
      fireEvent.click(screen.getByRole('button', { name: 'Reabrir fatura' }));
      expect(screen.getByText('Reabrir esta fatura?')).toBeTruthy();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancelar' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
      expect(posts(f)).toHaveLength(0);
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Reabrir fatura' })),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Reabrir fatura' }));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
      });
      await waitFor(() => expect(posts(f)).toHaveLength(1));
      await ocioso();
    });

    test('HU-22 #2: diferença sem nota mostra o erro no campo e não envia; com nota envia', async () => {
      const aberta = conferenciaComItens(
        [itemFatura()],
        {},
        { totalFatura: 7891, totalLancado: 5340, diferenca: 2551 },
      );
      const f = abrirApp('/faturas/9', {
        ...rotaGet(() => aberta),
        'POST /api/v1/faturas/9/fechar': () =>
          respostaJson(200, {
            ...aberta,
            fatura: { ...aberta.fatura, status: 'FECHADA', fechadaEm: FECHADA_EM },
          }),
      });
      await screen.findByText('COMPER');
      fireEvent.click(screen.getByRole('button', { name: 'Fechar fatura' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar fechamento' }));
      const campo = screen.getByLabelText('Nota de fechamento');
      const erro = screen.getByText('Explique a diferença na nota de fechamento.');
      expect(campo.getAttribute('aria-describedby')).toBe(erro.id);
      expect(campo.getAttribute('aria-invalid')).toBe('true');
      expect(posts(f)).toHaveLength(0);
      await waitFor(() => expect(document.activeElement).toBe(campo));
      fireEvent.change(campo, { target: { value: 'Compra da próxima fatura' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar fechamento' }));
      });
      await screen.findByText('Fechada em 20/12/2026');
      await ocioso();
      expect(await corpoDe(posts(f)[0])).toEqual({ nota: 'Compra da próxima fatura' });
    });

    test('HU-22 #4: Reabrir fatura pede confirmação, faz POST e as ações voltam', async () => {
      const fechada = conferenciaComItens(
        [SO_FATURA],
        {},
        { status: 'FECHADA', fechadaEm: FECHADA_EM, totalFatura: 2051, totalLancado: 2051, diferenca: 0 },
      );
      const aberta = conferenciaComItens(
        [SO_FATURA],
        {},
        { totalFatura: 2051, totalLancado: 2051, diferenca: 0 },
      );
      const f = abrirApp('/faturas/9', {
        ...rotaGet(() => fechada),
        'POST /api/v1/faturas/9/reabrir': () => respostaJson(200, aberta),
      });
      await screen.findByText('FOOD TO SAVE');
      expect(screen.queryByRole('button', { name: 'Criar lançamento' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Reabrir fatura' }));
      expect(posts(f)).toHaveLength(0);
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
      });
      expect(await screen.findByRole('button', { name: 'Criar lançamento' })).toBeTruthy();
      await ocioso();
      expect(posts(f)).toHaveLength(1);
      expect(screen.queryByText(/Fechada em/)).toBeNull();
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fechar fatura' })),
      );
    });

    test('HU-21: Mover para a próxima fatura trata 409 de conferido e reenvia com confirmação', async () => {
      let n = 0;
      const f = abrirApp('/faturas/9', {
        ...rotaGet(() =>
          conferenciaComItens([itemFatura()], { naoApareceram: [lancamentoNaFatura({ conferido: true })] }),
        ),
        'PUT /api/v1/lancamentos/40/competencia': () =>
          ++n === 1
            ? respostaProblema(
                409,
                'CONFIRMACAO_CONFERIDO_NECESSARIA',
                'Este lançamento já foi conferido. Mover para 01/2027?',
              )
            : respostaJson(200, {}),
      });
      await screen.findByText('COMPER');
      fireEvent.click(screen.getByRole('button', { name: /Não apareceu/ }));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Mover para a próxima fatura' }));
      });
      expect(await screen.findByText('Este lançamento já foi conferido. Mover para 01/2027?')).toBeTruthy();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar alteração' }));
      });
      await ocioso();
      const puts = f.chamadas.filter((c) => c.method === 'PUT');
      expect(puts).toHaveLength(2);
      expect(await corpoDe(puts[1])).toEqual({ competencia: '2027-01', confirmarConferido: true });
    });
  });
});
