import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, corpoDe, lancamento, listagens, ocioso, PREFS, pagina } from './testes-lancamentos';

const LISTA = () =>
  respostaJson(
    200,
    pagina(
      [lancamento({ conferido: true }), lancamento({ id: 8, estabelecimento: 'Padaria', aConfirmar: true })],
      {
        totais: { saidas: 124050, entradas: 0, liquido: 124050 },
      },
    ),
  );

describe('PaginaLancamentos (S-06)', () => {
  test('S-06: sinais tipográficos do item (despesa U+2212, receita +)', async () => {
    abrirApp('/lancamentos', {
      'GET /api/v1/lancamentos': () =>
        respostaJson(
          200,
          pagina([
            lancamento({ id: 21, estabelecimento: 'Mercado', valor: 1000 }),
            lancamento({ id: 22, estabelecimento: 'Salário', tipo: 'RECEITA', valor: 250000 }),
          ]),
        ),
    });
    expect(await screen.findByText('−R$ 10,00')).toBeTruthy();
    expect(screen.getByText('+R$ 2.500,00')).toBeTruthy();
  });

  test('HU-12 #1: total do filtro, filtro por meio com chip removível e busca', async () => {
    const f = abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': LISTA });
    expect(await screen.findByText('R$ 1.240,50')).toBeTruthy();
    expect(screen.getByText('Total do filtro')).toBeTruthy();
    expect(listagens(f)[0]?.toString()).toBe('competencia=2026-12&pagina=1&tamanho=50');

    fireEvent.click(screen.getByRole('button', { name: 'Filtros' }));
    fireEvent.change(await screen.findByLabelText('Meio'), { target: { value: '3' } });
    const remover = await screen.findByRole('button', { name: 'Remover filtro C6 crédito' });
    await waitFor(() => expect(listagens(f).some((p) => p.get('meioId') === '3')).toBe(true));
    await ocioso();

    const antes = listagens(f).length;
    fireEvent.click(remover);
    await waitFor(() => expect(listagens(f).length).toBeGreaterThan(antes));
    expect(listagens(f).at(-1)?.has('meioId')).toBe(false);
    await ocioso();

    fireEvent.change(screen.getByLabelText('Buscar'), { target: { value: 'pizza' } });
    await waitFor(() => expect(listagens(f).some((p) => p.get('texto') === 'pizza')).toBe(true));
    await ocioso();
  });

  test('HU-12 #2: Sem categoria envia semCategoria=true', async () => {
    const f = abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': LISTA });
    await screen.findByText('Comper');
    fireEvent.click(screen.getByRole('button', { name: 'Filtros' }));
    fireEvent.change(await screen.findByLabelText('Categoria'), { target: { value: 'sem' } });
    await waitFor(() => expect(listagens(f).some((p) => p.get('semCategoria') === 'true')).toBe(true));
    await ocioso();
  });

  test('RN-CAD-05: filtros listam itens inativos com o sufixo "(inativo)"', async () => {
    abrirApp('/lancamentos', {
      'GET /api/v1/lancamentos': LISTA,
      'GET /api/v1/meios-pagamento': () =>
        respostaJson(200, {
          itens: [
            {
              id: 2,
              nome: 'Conta',
              tipo: 'DEBITO',
              diaFechamento: null,
              diaVencimento: null,
              emissor: null,
              ativo: true,
            },
            {
              id: 5,
              nome: 'Nubank',
              tipo: 'CREDITO',
              diaFechamento: 3,
              diaVencimento: 10,
              emissor: null,
              ativo: false,
            },
          ],
        }),
      'GET /api/v1/responsaveis': () =>
        respostaJson(200, { itens: [{ id: 6, nome: 'Tio', titular: false, ativo: false }] }),
      'GET /api/v1/categorias': () =>
        respostaJson(200, { itens: [{ id: 9, nome: 'Academia', grupoOrcamento: null, ativo: false }] }),
    });
    await screen.findByText('Comper');
    fireEvent.click(screen.getByRole('button', { name: 'Filtros' }));
    const meio = await screen.findByLabelText('Meio');
    await waitFor(() => expect(within(meio).getByRole('option', { name: 'Nubank (inativo)' })).toBeTruthy());
    expect(within(meio).getByRole('option', { name: 'Conta' })).toBeTruthy();
    expect(
      within(screen.getByLabelText('Responsável')).getByRole('option', { name: 'Tio (inativo)' }),
    ).toBeTruthy();
    expect(
      within(screen.getByLabelText('Categoria')).getByRole('option', { name: 'Academia (inativo)' }),
    ).toBeTruthy();
    await ocioso();
  });

  test('indicadores: Conferido e A confirmar', async () => {
    abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': LISTA });
    const comper = (await screen.findByText('Comper')).closest('li') as HTMLElement;
    const padaria = screen.getByText('Padaria').closest('li') as HTMLElement;
    expect(within(comper).getByText('Conferido')).toBeTruthy();
    expect(within(padaria).getByText('A confirmar')).toBeTruthy();
    // A data saiu da linha: o cabeçalho do dia a mostra (T2-O5 CA-D01).
    expect(screen.getByRole('heading', { level: 2, name: /segunda-feira, 07\/12/ })).toBeTruthy();
    expect(within(comper).getByText(/Conta própria \(Pix\/débito\) · Eu/)).toBeTruthy();
    await ocioso();
  });

  test('RN-LAN-09: lançamento em fatura fechada mostra o cadeado com texto', async () => {
    abrirApp('/lancamentos', {
      'GET /api/v1/lancamentos': () =>
        respostaJson(
          200,
          pagina([lancamento({ emFaturaFechada: true }), lancamento({ id: 8, estabelecimento: 'Padaria' })]),
        ),
    });
    const comper = (await screen.findByText('Comper')).closest('li') as HTMLElement;
    expect(within(comper).getByText('em fatura fechada')).toBeTruthy();
    const padaria = screen.getByText('Padaria').closest('li') as HTMLElement;
    expect(within(padaria).queryByText('em fatura fechada')).toBeNull();
    await ocioso();
  });

  test('HU-12 #3: Carregar mais busca a página 2 e mostra as duas', async () => {
    const f = abrirApp('/lancamentos', {
      'GET /api/v1/lancamentos': (req) => {
        const p = new URL(req.url).searchParams.get('pagina');
        return respostaJson(
          200,
          p === '2'
            ? pagina([lancamento({ id: 99, estabelecimento: 'Outra' })], { total: 120, pagina: 2 })
            : pagina([lancamento()], { total: 120 }),
        );
      },
    });
    await screen.findByText('Comper');
    fireEvent.click(screen.getByRole('button', { name: 'Carregar mais' }));
    expect(await screen.findByText('Outra')).toBeTruthy();
    expect(screen.getByText('Comper')).toBeTruthy();
    expect(listagens(f).some((p) => p.get('pagina') === '2')).toBe(true);
    await ocioso();
  });

  test('HU-12 #4 / HU-11 #4: menu Ações → Editar (link) e Excluir com confirmação', async () => {
    let excluido = false;
    const f = abrirApp('/lancamentos', {
      'GET /api/v1/lancamentos': () => respostaJson(200, pagina(excluido ? [] : [lancamento()])),
      'DELETE /api/v1/lancamentos/7': () => {
        excluido = true;
        return respostaJson(204);
      },
    });
    await screen.findByText('Comper');
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Comper' }));
    expect(screen.getByRole('link', { name: 'Editar' }).getAttribute('href')).toBe('/lancamentos/7');
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(screen.getByText('Excluir este lançamento?')).toBeTruthy();
    const antes = listagens(f).length;
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() =>
      expect(f.chamadas.some((c) => c.method === 'DELETE' && c.url.endsWith('/api/v1/lancamentos/7'))).toBe(
        true,
      ),
    );
    await waitFor(() => expect(listagens(f).length).toBeGreaterThan(antes));
    expect(await screen.findByText('Nenhum lançamento neste mês.')).toBeTruthy();
    await ocioso();
  });

  test('deslizar ≥ 60 px para a esquerda revela o menu', async () => {
    abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': LISTA });
    const item = (await screen.findByText('Comper')).closest('li') as HTMLElement;
    fireEvent.touchStart(item, { touches: [{ clientX: 200, clientY: 10 }] });
    fireEvent.touchEnd(item, { changedTouches: [{ clientX: 120, clientY: 12 }] });
    expect(within(item).getByRole('link', { name: 'Editar' })).toBeTruthy();
    await ocioso();
  });

  test('mês anterior refaz a consulta', async () => {
    const f = abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': LISTA });
    await screen.findByText('Comper');
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    await waitFor(() => expect(listagens(f).some((p) => p.get('competencia') === '2026-11')).toBe(true));
    await ocioso();
  });

  test('estado vazio com Novo lançamento', async () => {
    abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': () => respostaJson(200, pagina([])) });
    expect(await screen.findByText('Nenhum lançamento neste mês.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Novo lançamento' }).length).toBeGreaterThan(1);
    await ocioso();
  });

  test('estado de erro com Tentar de novo', async () => {
    abrirApp('/lancamentos', {
      'GET /api/v1/lancamentos': () => respostaProblema(500, 'ERRO_INTERNO', 'falhou'),
    });
    expect(await screen.findByText('Algo deu errado.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    await ocioso();
  });

  test('Próximo mês refaz a consulta', async () => {
    const f = abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': LISTA });
    await screen.findByText('Comper');
    fireEvent.click(screen.getByRole('button', { name: 'Próximo mês' }));
    await waitFor(() => expect(listagens(f).some((p) => p.get('competencia') === '2027-01')).toBe(true));
    await ocioso();
  });

  test('grupo aparece só com o modo 50/30/20 ligado', async () => {
    const item = lancamento({ categoria: { id: 7, nome: 'Mercado', grupoOrcamento: 'NECESSIDADES' } });
    abrirApp('/lancamentos', {
      'GET /api/v1/lancamentos': () => respostaJson(200, pagina([item])),
      'GET /api/v1/preferencias': () => respostaJson(200, { ...PREFS, modoOrcamento: true }),
    });
    expect(await screen.findByText(/Eu · Necessidades/)).toBeTruthy();
    await ocioso();
  });

  test('sem o modo ligado, o grupo não aparece', async () => {
    const item = lancamento({ categoria: { id: 7, nome: 'Mercado', grupoOrcamento: 'NECESSIDADES' } });
    abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': () => respostaJson(200, pagina([item])) });
    await screen.findByText('Comper');
    expect(screen.queryByText(/Necessidades/)).toBeNull();
    await ocioso();
  });

  test('Escape fecha o menu e devolve o foco ao botão', async () => {
    abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': LISTA });
    await screen.findByText('Comper');
    const botao = screen.getByRole('button', { name: 'Ações de Comper' });
    fireEvent.click(botao);
    fireEvent.keyDown(screen.getByRole('link', { name: 'Editar' }), { key: 'Escape' });
    expect(screen.queryByRole('link', { name: 'Editar' })).toBeNull();
    expect(document.activeElement).toBe(botao);
    await ocioso();
  });

  test('deslize mais vertical que horizontal não abre o menu', async () => {
    abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': LISTA });
    const item = (await screen.findByText('Comper')).closest('li') as HTMLElement;
    fireEvent.touchStart(item, { touches: [{ clientX: 200, clientY: 10 }] });
    fireEvent.touchEnd(item, { changedTouches: [{ clientX: 130, clientY: 150 }] });
    expect(within(item).queryByRole('link', { name: 'Editar' })).toBeNull();
    await ocioso();
  });

  test('padrões com erro: Algo deu errado. e Tentar de novo carrega a lista', async () => {
    let n = 0;
    abrirApp('/lancamentos', {
      'GET /api/v1/lancamentos': LISTA,
      'GET /api/v1/lancamentos/padroes': () =>
        ++n === 1
          ? respostaProblema(500, 'ERRO_INTERNO', 'falhou')
          : respostaJson(200, { meioPagamentoId: 2, responsavelId: 1, hoje: '2026-12-07' }),
    });
    expect(await screen.findByText('Algo deu errado.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Comper')).toBeTruthy();
    await ocioso();
  });

  test('ao trocar o mês, o total e os itens antigos somem enquanto carrega', async () => {
    let liberar: () => void = () => {};
    const f = abrirApp('/lancamentos', {
      'GET /api/v1/lancamentos': async (req) => {
        if (new URL(req.url).searchParams.get('competencia') === '2026-11') {
          await new Promise<void>((r) => {
            liberar = r;
          });
          return respostaJson(
            200,
            pagina([lancamento({ id: 50, estabelecimento: 'Novembro' })], {
              totais: { saidas: 100, entradas: 0, liquido: 100 },
            }),
          );
        }
        return LISTA();
      },
    });
    expect(await screen.findByText('R$ 1.240,50')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    await waitFor(() => expect(listagens(f).some((p) => p.get('competencia') === '2026-11')).toBe(true));
    expect(screen.queryByText('R$ 1.240,50')).toBeNull();
    expect(screen.queryByText('Comper')).toBeNull();
    liberar();
    expect(await screen.findByText('Novembro')).toBeTruthy();
    expect(screen.getByText('R$ 1,00')).toBeTruthy();
    await ocioso();
  });

  test('RF-PAR-02: parcela aparece como "n/N" na lista', async () => {
    abrirApp('/lancamentos', {
      'GET /api/v1/lancamentos': () =>
        respostaJson(
          200,
          pagina([
            lancamento({
              estabelecimento: 'gta6',
              parcela: { parcelamentoId: 9, numero: 2, total: 4 },
            }),
          ]),
        ),
    });
    expect(await screen.findByText('gta6 2/4')).toBeTruthy();
    await ocioso();
  });

  test('ajuste Task 12: competencia inválida na URL cai no mês atual', async () => {
    const f = abrirApp('/lancamentos?competencia=2026-13', { 'GET /api/v1/lancamentos': LISTA });
    await screen.findByText('Comper');
    expect(listagens(f)[0]?.get('competencia')).toBe('2026-12');
    await ocioso();
  });

  test('competencia válida na URL é usada', async () => {
    const f = abrirApp('/lancamentos?competencia=2026-10', { 'GET /api/v1/lancamentos': LISTA });
    await screen.findByText('Comper');
    expect(listagens(f)[0]?.get('competencia')).toBe('2026-10');
    await ocioso();
  });

  test('RF-LAN-11: Selecionar mostra caixas rotuladas e a barra de lote envia só os campos alterados', async () => {
    let n = 0;
    const f = abrirApp('/lancamentos', {
      'GET /api/v1/lancamentos': LISTA,
      'PUT /api/v1/lancamentos/lote': () => {
        n += 1;
        return respostaJson(200, { atualizados: 2 });
      },
    });
    await screen.findByText('Padaria');
    fireEvent.click(screen.getByRole('button', { name: 'Selecionar' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Comper de 07/12' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Padaria de 07/12' }));
    expect(screen.getByText('2 selecionados')).toBeTruthy();
    const aplicar = screen.getByRole('button', { name: 'Aplicar' });
    expect(aplicar.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(aplicar);
    expect(n).toBe(0);
    await screen.findByRole('option', { name: 'Mercado' });
    fireEvent.change(screen.getByLabelText('Categoria', { selector: 'select' }), { target: { value: '7' } });
    expect(aplicar.getAttribute('aria-disabled')).toBe('false');
    fireEvent.click(aplicar);
    await waitFor(() => expect(n).toBe(1));
    const put = f.chamadas.find((c) => c.method === 'PUT');
    expect(await corpoDe(put)).toEqual({ ids: [7, 8], categoriaId: 7 });
    await waitFor(() => expect(screen.queryByText('2 selecionados')).toBeNull());
    expect(await screen.findByText('2 lançamentos atualizados.')).toBeTruthy();
    await ocioso();
  });

  test('RF-LAN-11: 404 mostra o erro e mantém a seleção', async () => {
    abrirApp('/lancamentos', {
      'GET /api/v1/lancamentos': LISTA,
      'PUT /api/v1/lancamentos/lote': () =>
        respostaProblema(404, 'RECURSO_NAO_ENCONTRADO', 'Recurso não encontrado.'),
    });
    await screen.findByText('Padaria');
    fireEvent.click(screen.getByRole('button', { name: 'Selecionar' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Comper de 07/12' }));
    await screen.findByRole('option', { name: 'Mãe' });
    fireEvent.change(screen.getByLabelText('Responsável', { selector: 'select' }), {
      target: { value: '4' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Recurso não encontrado.');
    expect(screen.getByText('1 selecionado')).toBeTruthy();
    expect(
      (screen.getByRole('checkbox', { name: 'Selecionar Comper de 07/12' }) as HTMLInputElement).checked,
    ).toBe(true);
    await ocioso();
  });

  test('RF-LAN-11: no máximo 100 selecionados', async () => {
    const muitos = Array.from({ length: 101 }, (_, i) =>
      lancamento({ id: 100 + i, estabelecimento: `Loja ${i}` }),
    );
    abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': () => respostaJson(200, pagina(muitos)) });
    await screen.findByText('Loja 0');
    fireEvent.click(screen.getByRole('button', { name: 'Selecionar' }));
    for (const c of screen.getAllByRole('checkbox')) fireEvent.click(c);
    expect(screen.getByText('100 selecionados')).toBeTruthy();
    expect((await screen.findByRole('alert')).textContent).toContain('Selecione no máximo 100 lançamentos.');
    await ocioso();
  });

  test('RF-LAN-11: sair da seleção devolve o foco ao botão Selecionar', async () => {
    abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': LISTA });
    await screen.findByText('Padaria');
    const botao = screen.getByRole('button', { name: 'Selecionar' });
    fireEvent.click(botao);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(document.activeElement === screen.getByRole('button', { name: 'Selecionar' })).toBe(true);
    await ocioso();
  });

  test('RF-LAN-11: mudar o mês limpa a seleção e a barra não envia nada', async () => {
    const f = abrirApp('/lancamentos', {
      'GET /api/v1/lancamentos': LISTA,
      'PUT /api/v1/lancamentos/lote': () => respostaJson(200, { atualizados: 1 }),
    });
    await screen.findByText('Padaria');
    fireEvent.click(screen.getByRole('button', { name: 'Selecionar' }));
    const caixa = () =>
      screen.getByRole('checkbox', { name: 'Selecionar Comper de 07/12' }) as HTMLInputElement;
    fireEvent.click(caixa());
    expect(screen.getByText('1 selecionado')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    await waitFor(() => expect(listagens(f).some((p) => p.get('competencia') === '2026-11')).toBe(true));
    await screen.findByText('Comper');
    expect(screen.queryByText('1 selecionado')).toBeNull();
    expect(caixa().checked).toBe(false);
    fireEvent.change(await screen.findByLabelText('Categoria', { selector: 'select' }), {
      target: { value: '7' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(false);
    await ocioso();
  });

  test('RF-LAN-11: caixas com alvo de toque de 44 px e foco no botão Selecionar após aplicar', async () => {
    abrirApp('/lancamentos', {
      'GET /api/v1/lancamentos': LISTA,
      'PUT /api/v1/lancamentos/lote': () => respostaJson(200, { atualizados: 1 }),
    });
    await screen.findByText('Padaria');
    fireEvent.click(screen.getByRole('button', { name: 'Selecionar' }));
    const caixa = screen.getByRole('checkbox', { name: 'Selecionar Comper de 07/12' });
    expect(caixa.parentElement?.className).toContain('min-h-11');
    expect(caixa.parentElement?.className).toContain('min-w-11');
    fireEvent.click(caixa);
    await screen.findByRole('option', { name: 'Mercado' });
    fireEvent.change(screen.getByLabelText('Categoria', { selector: 'select' }), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() => expect(screen.queryByRole('checkbox')).toBeNull());
    expect(document.activeElement === screen.getByRole('button', { name: 'Selecionar' })).toBe(true);
    await ocioso();
  });

  test('T2-O5 CA-D01: a lista tem um cabeçalho por dia com o total do dia, e as linhas ficam sob o dia certo', async () => {
    abrirApp('/lancamentos', {
      'GET /api/v1/lancamentos': () =>
        respostaJson(
          200,
          pagina([
            lancamento({ id: 1, estabelecimento: 'Comper', data: '2026-12-07', valor: 4590 }),
            lancamento({ id: 2, estabelecimento: 'Padaria', data: '2026-12-07', valor: 1000 }),
            lancamento({ id: 3, estabelecimento: 'Feira', data: '2026-12-05', valor: 2500 }),
          ]),
        ),
    });
    await screen.findByText('Comper');
    const dias = screen.getAllByRole('heading', { level: 2 });
    expect(dias.map((h) => h.textContent)).toEqual([
      expect.stringContaining('segunda-feira, 07/12'),
      expect.stringContaining('sábado, 05/12'),
    ]);
    expect(dias[0]?.textContent).toContain('Total do dia');
    expect(dias[0]?.textContent).toContain('R$ 55,90'); // 4590 + 1000, exato
    expect(dias[1]?.textContent).toContain('R$ 25,00');
    const secao = dias[0]?.closest('section') as HTMLElement;
    expect(within(secao).getByText('Padaria')).toBeTruthy();
    expect(within(secao).queryByText('Feira')).toBeNull();
    await ocioso();
  });

  test('T2-O5 CA-D04: filtros e busca cabem na largura e os chips têm alvo de 44 px', async () => {
    abrirApp('/lancamentos?data=2026-12-07', { 'GET /api/v1/lancamentos': LISTA });
    const busca = await screen.findByRole('searchbox');
    expect(busca.className).toContain('min-w-0');
    expect(busca.className).toContain('min-h-11');
    const chip = (await screen.findAllByRole('button', { name: /^Remover filtro/ }))[0] as HTMLElement;
    expect(chip.className).toContain('min-h-11');
    await ocioso();
  });
});
