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

const NUBANK = { ...C6, id: 4, nome: 'Nubank', diaFechamento: 10, diaVencimento: 17, emissor: 'GENERICO' };
const CONTA = {
  id: 7,
  nome: 'Conta própria',
  tipo: 'DEBITO',
  diaFechamento: null,
  diaVencimento: null,
  emissor: null,
  ativo: true,
};

const dialogo = async () => await screen.findByRole('dialog');
const salvar = (d: HTMLElement) => within(d).getByRole('button', { name: 'Salvar' });

describe('Cadastros: lista e folha (T2-O5 UX-03)', () => {
  test('T2-O5 CA-C01: quatro abas com ícone, a ativa marcada, e ?aba= abre a aba certa', async () => {
    abrir(
      { 'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }) },
      '/mais/cadastros?aba=categorias',
    );
    const lista = await screen.findByRole('tablist', { name: 'Cadastros' });
    const abas = within(lista).getAllByRole('tab');
    expect(abas.map((a) => a.textContent)).toEqual(['Meios', 'Responsáveis', 'Categorias', 'Veículos']);
    expect(abas.every((a) => a.querySelector('svg'))).toBe(true);
    expect(screen.getByRole('tab', { name: 'Categorias' }).getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByText('Nenhuma categoria ainda.')).toBeTruthy();
  });

  test('T2-O5 CA-C01: ?aba= inválida cai em Meios', async () => {
    abrir({ 'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }) }, '/mais/cadastros?aba=x');
    expect((await screen.findByRole('tab', { name: 'Meios' })).getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByText('Nenhum meio de pagamento ainda.')).toBeTruthy();
  });

  test('T2-O5 CA-C02: meios em dois grupos, cada linha com resumo e sem botões de ação', async () => {
    abrir({ 'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [CONTA, NUBANK] }) });
    expect(await screen.findByRole('heading', { level: 2, name: 'Cartões de crédito' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Contas e outros' })).toBeTruthy();
    const linha = screen.getByRole('button', { name: /Nubank/ });
    expect(linha.textContent).toContain('Crédito · fecha dia 10, vence dia 17');
    expect(linha.querySelector('svg')).toBeTruthy();
    for (const nome of ['Editar', 'Inativar', 'Excluir']) {
      expect(screen.queryByRole('button', { name: nome })).toBeNull();
    }
  });

  test('T2-O5 CA-C03: tocar na linha abre a folha preenchida; salvar envia PUT, fecha e anuncia', async () => {
    const f = abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [NUBANK] }),
      'PUT /api/v1/meios-pagamento/4': () => respostaJson(200, { ...NUBANK, nome: 'Nubank Ultra' }),
    });
    fireEvent.click(await screen.findByRole('button', { name: /Nubank/ }));
    const d = await dialogo();
    expect(within(d).getByRole('heading', { name: 'Editar Nubank' })).toBeTruthy();
    const nome = within(d).getByLabelText('Nome') as HTMLInputElement;
    expect(nome.value).toBe('Nubank');
    fireEvent.change(nome, { target: { value: 'Nubank Ultra' } });
    fireEvent.click(salvar(d));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(true));
    const put = f.chamadas.find((c) => c.method === 'PUT') as Request;
    expect(new URL(put.url).pathname).toBe('/api/v1/meios-pagamento/4');
    expect(JSON.parse(await put.text())).toMatchObject({ nome: 'Nubank Ultra', tipo: 'CREDITO' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await screen.findByRole('status')).textContent).toContain('Cadastro salvo.');
  });

  test('T2-O5 CA-C04: Novo com campo obrigatório vazio mostra o erro ligado ao campo e mantém a folha', async () => {
    const f = abrir({ 'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Novo meio de pagamento' }));
    const d = await dialogo();
    fireEvent.change(within(d).getByLabelText('Nome'), { target: { value: 'Nubank' } });
    fireEvent.click(within(d).getByRole('radio', { name: 'Crédito' }));
    fireEvent.click(salvar(d));
    const msgs = await within(d).findAllByText('Informe o dia (1 a 31).');
    expect(msgs).toHaveLength(2);
    expect(within(d).getByLabelText('Dia de fechamento').getAttribute('aria-describedby')).toBe(
      msgs[0]?.id ?? '',
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(posts(f)).toHaveLength(0);
  });

  test('T2-O5 CA-C08: crédito mostra dias lado a lado e emissor; outro tipo esconde e envia nulos', async () => {
    const f = abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }),
      'POST /api/v1/meios-pagamento': () => respostaJson(201, { ...C6, id: 9, nome: 'Conta', tipo: 'PIX' }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Novo meio de pagamento' }));
    const d = await dialogo();
    fireEvent.change(within(d).getByLabelText('Nome'), { target: { value: 'Conta' } });
    expect(within(d).getByLabelText('Dia de fechamento')).toBeTruthy();
    expect(within(d).getByLabelText('Dia de vencimento')).toBeTruthy();
    expect(within(d).getByRole('radiogroup', { name: 'Emissor' })).toBeTruthy();
    fireEvent.change(within(d).getByLabelText('Dia de fechamento'), { target: { value: '40' } });
    fireEvent.click(within(d).getByRole('radio', { name: 'Pix' }));
    expect(within(d).queryByLabelText('Dia de fechamento')).toBeNull();
    expect(within(d).queryByRole('radiogroup', { name: 'Emissor' })).toBeNull();
    fireEvent.click(salvar(d));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    expect(JSON.parse(await (posts(f)[0] as Request).text())).toEqual({
      nome: 'Conta',
      tipo: 'PIX',
      diaFechamento: null,
      diaVencimento: null,
      emissor: null,
    });
  });

  test('T2-O5 CA-C05: excluir em uso explica, oferece Inativar, avisa com Desfazer e desfazer reativa', async () => {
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
      'POST /api/v1/meios-pagamento/2/reativar': () => {
        inativado = false;
        return respostaJson(200, C6);
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: /C6 crédito/ }));
    let d = await dialogo();
    fireEvent.click(within(d).getByRole('button', { name: 'Excluir' }));
    expect(within(d).getByText('Excluir C6 crédito?')).toBeTruthy();
    fireEvent.click(within(d).getByRole('button', { name: 'Confirmar' }));
    expect(
      await within(d).findByText('Este item tem lançamentos vinculados. Inative em vez de excluir.'),
    ).toBeTruthy();
    fireEvent.click(within(d).getByRole('button', { name: 'Inativar' }));
    await waitFor(() =>
      expect(f.chamadas.some((c) => c.url.endsWith('/meios-pagamento/2/inativar'))).toBe(true),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const aviso = await screen.findByRole('status');
    expect(aviso.textContent).toContain('C6 crédito inativado.');
    fireEvent.click(within(aviso).getByRole('button', { name: 'Desfazer' }));
    await waitFor(() =>
      expect(f.chamadas.some((c) => c.url.endsWith('/meios-pagamento/2/reativar'))).toBe(true),
    );
    d = undefined as never;
  });

  test('falha de exclusão que não é CADASTRO_EM_USO mantém Confirmar e mostra erro genérico', async () => {
    abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [C6] }),
      'DELETE /api/v1/meios-pagamento/2': () => respostaJson(500, {}),
    });
    fireEvent.click(await screen.findByRole('button', { name: /C6 crédito/ }));
    const d = await dialogo();
    fireEvent.click(within(d).getByRole('button', { name: 'Excluir' }));
    fireEvent.click(within(d).getByRole('button', { name: 'Confirmar' }));
    expect((await within(d).findByRole('alert')).textContent).toContain('Algo deu errado.');
    expect(within(d).getByRole('button', { name: 'Confirmar' })).toBeTruthy();
    expect(within(d).queryByRole('button', { name: 'Inativar' })).toBeNull();
  });

  test('T2-O5 CA-C07: inativos ficam recolhidos e abrem com aria-expanded', async () => {
    abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [NUBANK, { ...C6, ativo: false }] }),
    });
    const botao = await screen.findByRole('button', { name: /Inativos \(1\)/ });
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('C6 crédito')).toBeNull();
    fireEvent.click(botao);
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    const linha = (await screen.findByText('C6 crédito')).closest('button') as HTMLElement;
    expect(linha.textContent).toContain('Inativo');
    fireEvent.click(linha);
    const d = await dialogo();
    expect(within(d).getByRole('button', { name: 'Reativar' })).toBeTruthy();
    expect(within(d).queryByLabelText('Nome')).toBeNull();
  });

  test('HU-07 #1: criar responsável; #2 nome duplicado ligado ao campo', async () => {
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
    fireEvent.click(await screen.findByRole('button', { name: 'Novo responsável' }));
    let d = await dialogo();
    fireEvent.change(within(d).getByLabelText('Nome'), { target: { value: 'Mãe' } });
    fireEvent.click(salvar(d));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    expect(JSON.parse(await (posts(f)[0] as Request).text())).toEqual({ nome: 'Mãe' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    duplicar = true;
    fireEvent.click(await screen.findByRole('button', { name: 'Novo responsável' }));
    d = await dialogo();
    fireEvent.change(within(d).getByLabelText('Nome'), { target: { value: 'Mãe' } });
    fireEvent.click(salvar(d));
    const msg = await within(d).findByText('Já existe um item com este nome.');
    expect(within(d).getByLabelText('Nome').getAttribute('aria-describedby')).toBe(msg.id);
  });

  test('T2-O5 CA-C06: titular só renomeia, sem Inativar nem Excluir, com a explicação', async () => {
    const f = abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }),
      'GET /api/v1/responsaveis': () =>
        respostaJson(200, { itens: [{ id: 1, nome: 'Eu', titular: true, ativo: true }] }),
      'PUT /api/v1/responsaveis/1': () =>
        respostaJson(200, { id: 1, nome: 'Ana', titular: true, ativo: true }),
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Responsáveis' }));
    const linha = (await screen.findByText('Eu')).closest('button') as HTMLElement;
    expect(linha.textContent).toContain('Titular');
    fireEvent.click(linha);
    const d = await dialogo();
    expect(within(d).queryByRole('button', { name: 'Excluir' })).toBeNull();
    expect(within(d).queryByRole('button', { name: 'Inativar' })).toBeNull();
    expect(within(d).getByText(/O titular é você/)).toBeTruthy();
    fireEvent.change(within(d).getByLabelText('Nome'), { target: { value: 'Ana' } });
    fireEvent.click(salvar(d));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(true));
    const put = f.chamadas.find((c) => c.method === 'PUT') as Request;
    expect(JSON.parse(await put.text())).toEqual({ nome: 'Ana' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('T2-O5 CA-G04 (HU-08 #2): modo 50/30/20 desligado não mostra Grupo nem 50/30/20', async () => {
    abrir({ 'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }) });
    fireEvent.click(await screen.findByRole('tab', { name: 'Categorias' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Nova categoria' }));
    const d = await dialogo();
    await within(d).findByLabelText('Nome');
    expect(within(d).queryByRole('radiogroup', { name: 'Grupo' })).toBeNull();
    expect(document.body.textContent).not.toContain('Necessidades');
    expect(document.body.textContent).not.toContain('50/30/20');
  });

  test('T2-O5 CA-G04 (HU-08 #3): modo ligado mostra o Grupo com as quatro opções', async () => {
    abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }),
      'GET /api/v1/preferencias': () => respostaJson(200, { ...PREFS, modoOrcamento: true }),
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Categorias' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Nova categoria' }));
    const d = await dialogo();
    const grupo = await within(d).findByRole('radiogroup', { name: 'Grupo' });
    expect(
      within(grupo)
        .getAllByRole('radio')
        .map((o) => o.textContent),
    ).toEqual(['Nenhum', 'Necessidades', 'Desejos', 'Poupança/Dívidas']);
  });

  test('T2-O5 CA-C09: lista vazia mostra a mensagem com ação Novo', async () => {
    abrir({ 'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }) });
    expect(await screen.findByText('Nenhum meio de pagamento ainda.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Novo meio de pagamento' })).toBeTruthy();
  });

  test('T2-O5 CA-C09: GET 500 mostra erro e Tentar de novo', async () => {
    abrir({ 'GET /api/v1/meios-pagamento': () => respostaJson(500, {}) });
    expect(await screen.findByText('Algo deu errado.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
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
    fireEvent.click(await screen.findByRole('button', { name: /Mercado/ }));
    const d = await dialogo();
    fireEvent.change(within(d).getByLabelText('Nome'), { target: { value: 'Feira' } });
    fireEvent.click(salvar(d));
    await waitFor(() => expect(corpo).not.toBeNull());
    expect(corpo).toEqual({ nome: 'Feira', grupoOrcamento: 'NECESSIDADES', combustivel: false });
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
    fireEvent.click(await screen.findByRole('button', { name: 'Nova categoria' }));
    const d = await dialogo();
    fireEvent.change(within(d).getByLabelText('Nome'), { target: { value: 'Gasolina' } });
    fireEvent.click(within(d).getByRole('switch', { name: /Categoria de combustível/ }));
    fireEvent.click(salvar(d));
    await waitFor(() => expect(corpo).not.toBeNull());
    expect(corpo).toMatchObject({ nome: 'Gasolina', combustivel: true });
  });

  test('funcionalidade 8 (RN-VEI-01): aba Veículos mostra o vazio e cria com combustível padrão', async () => {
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
    fireEvent.click(screen.getByRole('button', { name: 'Novo veículo' }));
    const d = await dialogo();
    fireEvent.change(within(d).getByLabelText('Nome'), { target: { value: 'Civic' } });
    expect(within(d).getByRole('radio', { name: 'Gasolina' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(within(d).getByRole('radio', { name: 'Etanol' }));
    fireEvent.click(salvar(d));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    expect(corpo).toEqual({ nome: 'Civic', combustivelPadrao: 'ETANOL' });
  });

  test('funcionalidade 8: veículo listado mostra o combustível', async () => {
    abrir({
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [] }),
      'GET /api/v1/veiculos': () =>
        respostaJson(200, { itens: [{ id: 1, nome: 'Civic', combustivelPadrao: 'DIESEL', ativo: true }] }),
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Veículos' }));
    const linha = (await screen.findByText('Civic')).closest('button') as HTMLElement;
    expect(linha.textContent).toContain('Diesel');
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
    fireEvent.click(await screen.findByRole('button', { name: 'Novo responsável' }));
    const d = await dialogo();
    fireEvent.change(within(d).getByLabelText('Nome'), { target: { value: 'Mãe' } });
    fireEvent.click(salvar(d));
    await waitFor(() => {
      for (const chave of derivadas) expect(queryClient.getQueryState(chave)?.isInvalidated).toBe(true);
    });
  });
});
