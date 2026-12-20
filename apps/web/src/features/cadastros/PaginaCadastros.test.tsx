import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  criarFetchFalso,
  type RotasFalsas,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

const PREFS = {
  toleranciaDias: 3,
  fuso: 'America/Campo_Grande',
  modoOrcamento: false,
  incluirTerceirosNoSaldo: true,
  usarLlm: false,
  convencaoCompetencia: 'FIM_CICLO',
};

const C6 = {
  id: 2,
  nome: 'C6 crédito',
  tipo: 'CREDITO',
  diaFechamento: 20,
  diaVencimento: 27,
  emissor: 'C6',
  ativo: true,
};

function abrir(rotas: RotasFalsas, rota = '/mais/cadastros') {
  const f = criarFetchFalso({
    'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
    'GET /api/v1/responsaveis': () => respostaJson(200, { itens: [] }),
    'GET /api/v1/categorias': () => respostaJson(200, { itens: [] }),
    ...rotas,
  });
  renderizarComApp(undefined, { rota, fetch: f.fetch, sessaoInicial: sessaoDto('USER') });
  return f;
}

const posts = (f: { chamadas: Request[] }) => f.chamadas.filter((c) => c.method === 'POST');

describe('PaginaCadastros', () => {
  test('HU-06 #1: crédito mostra dias e emissor; vazio não envia; Pix esconde os campos', async () => {
    const f = abrir({ 'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }) });
    expect(await screen.findByRole('tablist')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar' }));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Nubank' } });
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'CREDITO' } });
    expect(screen.getByLabelText('Dia de fechamento')).toBeTruthy();
    expect(screen.getByLabelText('Dia de vencimento')).toBeTruthy();
    expect(screen.getByLabelText('Emissor')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    const msgs = await screen.findAllByText('Informe o dia (1 a 31).');
    expect(msgs).toHaveLength(2);
    expect(screen.getByLabelText('Dia de fechamento').getAttribute('aria-describedby')).toBe(
      msgs[0]?.id ?? '',
    );
    expect(posts(f)).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'PIX' } });
    expect(screen.queryByLabelText('Dia de fechamento')).toBeNull();
    expect(screen.queryByLabelText('Dia de vencimento')).toBeNull();
    expect(screen.queryByLabelText('Emissor')).toBeNull();
  });

  test('HU-06 #3: excluir em uso mostra o detalhe e permite inativar', async () => {
    let inativado = false;
    const f = abrir({
      'GET /api/v1/meios-pagamento': () =>
        respostaJson(200, { itens: [inativado ? { ...C6, ativo: false } : C6] }),
      'DELETE /api/v1/meios-pagamento/2': () =>
        respostaProblema(
          409,
          'CADASTRO_EM_USO',
          'Este item tem lançamentos vinculados. Inative em vez de excluir.',
        ),
      'POST /api/v1/meios-pagamento/2/inativar': () => {
        inativado = true;
        return respostaJson(200, { ...C6, ativo: false });
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }));
    expect(screen.getByText('Excluir C6 crédito?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    // T2-O1 CA-09 (C-03): o 409 vira o segundo passo do ConfirmarAcao, que oferece Inativar.
    expect(
      await screen.findByText('Este item tem lançamentos vinculados. Inative em vez de excluir.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Inativar' }));
    await waitFor(() =>
      expect(f.chamadas.some((c) => c.url.endsWith('/api/v1/meios-pagamento/2/inativar'))).toBe(true),
    );
    const inativos = await screen.findByRole('region', { name: 'Inativos' });
    expect(within(inativos).getByText('Inativo')).toBeTruthy();
  });

  test('HU-07 #1: criar responsável; #2 nome duplicado ligado ao campo; titular protegido', async () => {
    let duplicar = false;
    const f = abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }),
      'GET /api/v1/responsaveis': () =>
        respostaJson(200, { itens: [{ id: 1, nome: 'Eu', titular: true, ativo: true }] }),
      'POST /api/v1/responsaveis': () =>
        duplicar
          ? respostaProblema(409, 'NOME_DUPLICADO', 'Já existe um item com este nome.', {
              erros: [{ campo: 'nome', mensagem: 'Já existe um item com este nome.' }],
            })
          : respostaJson(201, { id: 3, nome: 'Mãe', titular: false, ativo: true }),
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Responsáveis' }));
    const linha = (await screen.findByText('Eu')).closest('li') as HTMLElement;
    expect(within(linha).getByText('Titular')).toBeTruthy();
    expect(within(linha).queryByRole('button', { name: 'Excluir' })).toBeNull();
    expect(within(linha).queryByRole('button', { name: 'Inativar' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Mãe' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    expect(JSON.parse(await (posts(f)[0] as Request).text())).toEqual({ nome: 'Mãe' });

    duplicar = true;
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar' }));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Mãe' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    const msg = await screen.findByText('Já existe um item com este nome.');
    expect(screen.getByLabelText('Nome').getAttribute('aria-describedby')).toBe(msg.id);
  });

  test('S-19: titular pode ser renomeado (só Editar, só o campo nome)', async () => {
    const f = abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }),
      'GET /api/v1/responsaveis': () =>
        respostaJson(200, { itens: [{ id: 1, nome: 'Eu', titular: true, ativo: true }] }),
      'PUT /api/v1/responsaveis/1': () =>
        respostaJson(200, { id: 1, nome: 'Ana', titular: true, ativo: true }),
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Responsáveis' }));
    const linha = (await screen.findByText('Eu')).closest('li') as HTMLElement;
    expect(within(linha).queryByRole('button', { name: 'Excluir' })).toBeNull();
    expect(within(linha).queryByRole('button', { name: 'Inativar' })).toBeNull();
    fireEvent.click(within(linha).getByRole('button', { name: 'Editar' }));
    const nome = await screen.findByLabelText('Nome');
    fireEvent.change(nome, { target: { value: 'Ana' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(true));
    const put = f.chamadas.find((c) => c.method === 'PUT') as Request;
    expect(new URL(put.url).pathname).toBe('/api/v1/responsaveis/1');
    expect(JSON.parse(await put.text())).toEqual({ nome: 'Ana' });
    await waitFor(() => expect(screen.queryByLabelText('Nome')).toBeNull());
  });

  test('HU-08 #2: modo desligado não mostra Grupo nem 50/30/20', async () => {
    abrir({ 'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }) });
    fireEvent.click(await screen.findByRole('tab', { name: 'Categorias' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar' }));
    await screen.findByLabelText('Nome');
    expect(screen.queryByLabelText('Grupo')).toBeNull();
    expect(document.body.textContent).not.toContain('Necessidades');
    expect(document.body.textContent).not.toContain('50/30/20');
  });

  test('HU-08 #3: modo ligado mostra o select Grupo', async () => {
    abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }),
      'GET /api/v1/preferencias': () => respostaJson(200, { ...PREFS, modoOrcamento: true }),
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Categorias' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar' }));
    const grupo = await screen.findByLabelText('Grupo');
    const opcoes = within(grupo)
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(opcoes).toEqual(['Nenhum', 'Necessidades', 'Desejos', 'Poupança/Dívidas']);
  });

  test('lista vazia mostra a mensagem', async () => {
    abrir({ 'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }) });
    expect(await screen.findByText('Nenhum meio de pagamento ainda.')).toBeTruthy();
  });

  test('GET 500 mostra erro e Tentar de novo', async () => {
    abrir({ 'GET /api/v1/meios-pagamento': () => respostaJson(500, {}) });
    expect(await screen.findByText('Algo deu errado.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
  });

  test('trocar Crédito (dia inválido) para Pix e salvar envia dias e emissor null', async () => {
    const f = abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }),
      'POST /api/v1/meios-pagamento': () => respostaJson(201, { ...C6, id: 9, nome: 'Conta', tipo: 'PIX' }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar' }));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Conta' } });
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'CREDITO' } });
    fireEvent.change(screen.getByLabelText('Dia de fechamento'), { target: { value: '40' } });
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'PIX' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    expect(JSON.parse(await (posts(f)[0] as Request).text())).toEqual({
      nome: 'Conta',
      tipo: 'PIX',
      diaFechamento: null,
      diaVencimento: null,
      emissor: null,
    });
  });

  test('falha de exclusão que não é CADASTRO_EM_USO mantém Confirmar e mostra erro genérico', async () => {
    abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [C6] }),
      'DELETE /api/v1/meios-pagamento/2': () => respostaJson(500, {}),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Algo deu errado.');
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Inativar' })).toBeNull();
  });

  test('editar categoria com modo desligado preserva o grupo', async () => {
    let corpo: unknown = null;
    abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }),
      'GET /api/v1/categorias': () =>
        respostaJson(200, {
          itens: [{ id: 5, nome: 'Mercado', grupoOrcamento: 'NECESSIDADES', ativo: true }],
        }),
      'PUT /api/v1/categorias/5': async (req) => {
        corpo = await req.json();
        return respostaJson(200, { id: 5, nome: 'Feira', grupoOrcamento: 'NECESSIDADES', ativo: true });
      },
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Categorias' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Feira' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(corpo).not.toBeNull());
    expect(corpo).toEqual({ nome: 'Feira', grupoOrcamento: 'NECESSIDADES', combustivel: false });
  });

  test('abas: tablist rotulado, roving tabindex e setas', async () => {
    abrir({ 'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }) });
    const lista = await screen.findByRole('tablist', { name: 'Cadastros' });
    const abas = within(lista).getAllByRole('tab');
    expect(abas.map((a) => a.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1']);
    fireEvent.keyDown(abas[0] as HTMLElement, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Responsáveis' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Responsáveis' }).getAttribute('tabindex')).toBe('0');
    fireEvent.keyDown(abas[1] as HTMLElement, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Meios de pagamento' }).getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  test('botões de linha mantêm o nome e apontam para o nome do item', async () => {
    abrir({ 'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [C6] }) });
    const excluir = await screen.findByRole('button', { name: 'Excluir' });
    const ref = excluir.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(ref)?.textContent).toBe('C6 crédito');
  });
});

describe('PaginaCadastros ?aba=', () => {
  test('S-19: ?aba=categorias abre a aba Categorias', async () => {
    abrir({}, '/mais/cadastros?aba=categorias');
    const aba = await screen.findByRole('tab', { name: 'Categorias' });
    expect(aba.getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByText('Nenhuma categoria ainda.')).toBeTruthy();
  });

  test('?aba= inválida cai em Meios de pagamento', async () => {
    abrir({ 'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }) }, '/mais/cadastros?aba=x');
    const aba = await screen.findByRole('tab', { name: 'Meios de pagamento' });
    expect(aba.getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByText('Nenhum meio de pagamento ainda.')).toBeTruthy();
  });
});

describe('cadastros e telas derivadas (M-08)', () => {
  test('CA-34: salvar um cadastro invalida o que deriva dele (resumo do mês, a receber, faturas, parcelas)', async () => {
    const f = criarFetchFalso({
      'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }),
      'GET /api/v1/responsaveis': () => respostaJson(200, { itens: [] }),
      'GET /api/v1/categorias': () => respostaJson(200, { itens: [] }),
      'POST /api/v1/responsaveis': () =>
        respostaJson(201, { id: 3, nome: 'Mãe', titular: false, ativo: true }),
    });
    const { queryClient } = renderizarComApp(undefined, {
      rota: '/mais/cadastros',
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    const derivadas = [
      ['resumo-mes', '2026-12'],
      ['a-receber'],
      ['faturas'],
      ['fatura', 5],
      ['parcelamentos'],
    ];
    for (const chave of derivadas) queryClient.setQueryData(chave, { itens: [] });

    fireEvent.click(await screen.findByRole('tab', { name: 'Responsáveis' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar' }));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Mãe' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      for (const chave of derivadas) expect(queryClient.getQueryState(chave)?.isInvalidated).toBe(true);
    });
  });
  test('funcionalidade 8 (RN-VEI-01): aba Veículos lista, cria com combustível padrão e mostra o vazio', async () => {
    let corpo: unknown = null;
    const f = abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }),
      'GET /api/v1/veiculos': () => respostaJson(200, { itens: [] }),
      'POST /api/v1/veiculos': async (req) => {
        corpo = await req.json();
        return respostaJson(201, { id: 1, nome: 'Civic', combustivelPadrao: 'ETANOL', ativo: true });
      },
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Veículos' }));
    expect(await screen.findByText('Nenhum veículo ainda.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Civic' } });
    expect((screen.getByLabelText('Combustível padrão') as HTMLSelectElement).value).toBe('GASOLINA');
    fireEvent.change(screen.getByLabelText('Combustível padrão'), { target: { value: 'ETANOL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    expect(corpo).toEqual({ nome: 'Civic', combustivelPadrao: 'ETANOL' });
  });

  test('funcionalidade 8: veículo listado mostra o combustível e permite inativar', async () => {
    abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }),
      'GET /api/v1/veiculos': () =>
        respostaJson(200, {
          itens: [{ id: 1, nome: 'Civic', combustivelPadrao: 'DIESEL', ativo: true }],
        }),
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Veículos' }));
    expect(await screen.findByText('Civic')).toBeTruthy();
    expect(screen.getByText('Diesel')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Inativar/ })).toBeTruthy();
  });

  test('funcionalidade 8 (P-3): a categoria pode ser marcada como de combustível', async () => {
    let corpo: unknown = null;
    abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }),
      'POST /api/v1/categorias': async (req) => {
        corpo = await req.json();
        return respostaJson(201, {
          id: 9,
          nome: 'Gasolina',
          grupoOrcamento: null,
          combustivel: true,
          ativo: true,
        });
      },
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Categorias' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar' }));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Gasolina' } });
    fireEvent.click(screen.getByLabelText(/Categoria de combustível/));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(corpo).not.toBeNull());
    expect(corpo).toMatchObject({ nome: 'Gasolina', combustivel: true });
  });
});
