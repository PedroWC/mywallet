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

function abrir(rotas: RotasFalsas) {
  const f = criarFetchFalso({
    'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
    'GET /api/v1/responsaveis': () => respostaJson(200, { itens: [] }),
    'GET /api/v1/categorias': () => respostaJson(200, { itens: [] }),
    ...rotas,
  });
  renderizarComApp(undefined, { rota: '/mais/cadastros', fetch: f.fetch, sessaoInicial: sessaoDto('USER') });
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
    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain('Este item tem lançamentos vinculados. Inative em vez de excluir.');
    fireEvent.click(within(alerta.parentElement as HTMLElement).getByRole('button', { name: 'Inativar' }));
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
});
