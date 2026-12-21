import { describe, expect, test } from 'bun:test';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import {
  criarFetchFalso,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';
import { abrirApp, C6, CONTA, ocioso, PREFS } from '../lancamentos/testes-lancamentos';
import { PaginaImportarFatura } from './PaginaImportarFatura';
import { conferencia } from './testes-faturas';

const posts = (f: { chamadas: Request[] }) => f.chamadas.filter((c) => c.method === 'POST');
const formDe = (r: Request | undefined) => (r as Request).clone().formData();
const pdf = () => new File(['%PDF-'], 'fatura.pdf', { type: 'application/pdf' });

async function abrir(rotas: Parameters<typeof abrirApp>[1] = {}) {
  const f = abrirApp('/faturas/importar', rotas);
  await screen.findByRole('radiogroup', { name: 'Cartão' });
  await screen.findByRole('radio', { name: 'C6 crédito' });
  await ocioso();
  return f;
}

async function preencherEEnviar() {
  fireEvent.click(screen.getByRole('radio', { name: 'C6 crédito' }));
  fireEvent.change(screen.getByLabelText('Arquivo PDF'), { target: { files: [pdf()] } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Importar' }));
  });
  await ocioso();
}

describe('PaginaImportarFatura (S-11)', () => {
  test('HU-18 #1: envia o multipart e navega para a conferência', async () => {
    const f = criarFetchFalso({
      'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
      'GET /api/v1/lancamentos/padroes': () =>
        respostaJson(200, { meioPagamentoId: 2, responsavelId: 1, hoje: '2026-12-07' }),
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [CONTA, C6] }),
      'POST /api/v1/faturas/importar': () => respostaJson(201, conferencia()),
    });
    renderizarComApp(
      <Routes>
        <Route path="/" element={<PaginaImportarFatura />} />
        <Route path="/faturas/:id" element={<h1>Fatura C6 crédito · 12/2026</h1>} />
      </Routes>,
      { rota: '/', fetch: f.fetch, sessaoInicial: sessaoDto('USER') },
    );
    await screen.findByRole('radio', { name: 'C6 crédito' });
    expect(screen.queryByRole('radio', { name: 'Conta própria (Pix/débito)' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Mês da fatura' }).textContent).toContain('dezembro de 2026');
    fireEvent.click(screen.getByRole('radio', { name: 'C6 crédito' }));
    fireEvent.change(screen.getByLabelText('Arquivo PDF'), { target: { files: [pdf()] } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Importar' }));
    });
    await screen.findByRole('heading', { name: 'Fatura C6 crédito · 12/2026' });
    const form = await formDe(posts(f)[0]);
    expect(form.get('meioPagamentoId')).toBe('3');
    expect(form.get('competencia')).toBe('2026-12');
    expect(form.get('substituir')).toBe('false');
    expect((form.get('arquivo') as File).name).toBe('fatura.pdf');
    expect(form.get('senha')).toBeNull();
    expect(posts(f).length).toBe(1);
  });

  test('sem cartão de crédito: orienta o cadastro', async () => {
    abrirApp('/faturas/importar', {
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [CONTA] }),
    });
    expect(await screen.findByText('Cadastre um cartão de crédito para importar faturas.')).toBeTruthy();
    await ocioso();
  });

  test('valida extensão no cliente, sem enviar', async () => {
    const f = await abrir();
    fireEvent.change(screen.getByLabelText('Arquivo PDF'), {
      target: { files: [new File(['x'], 'fatura.txt')] },
    });
    expect(screen.getByText('O arquivo precisa ser um PDF.')).toBeTruthy();
    expect(posts(f).length).toBe(0);
  });

  test('HU-18 #2: PDF já importado mostra a mensagem e o link da fatura', async () => {
    await abrir({
      'POST /api/v1/faturas/importar': () =>
        respostaProblema(409, 'FATURA_JA_IMPORTADA', 'Este PDF já foi importado em 20/12/2026.', {
          faturaId: 5,
        }),
    });
    await preencherEEnviar();
    expect(await screen.findByText('Este PDF já foi importado em 20/12/2026.')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Abrir conferência' });
    expect(link.getAttribute('href')).toBe('/faturas/5');
    await waitFor(() => expect(document.activeElement).toBe(link));
  });

  test('HU-18 #3: PDF com senha foca o campo e reenvia com a senha', async () => {
    let n = 0;
    const f = await abrir({
      'POST /api/v1/faturas/importar': () =>
        n++ === 0
          ? respostaProblema(422, 'PDF_COM_SENHA', 'O PDF tem senha. Informe a senha.')
          : respostaJson(201, conferencia()),
    });
    await preencherEEnviar();
    const campo = (await screen.findByLabelText('Senha do PDF')) as HTMLInputElement;
    await waitFor(() => expect(document.activeElement).toBe(campo));
    expect(campo.type).toBe('password');
    expect(campo.getAttribute('autocomplete')).toBe('off');
    expect(campo.getAttribute('aria-describedby')).toBeTruthy();
    fireEvent.change(campo, { target: { value: 'segredo' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Importar' }));
    });
    await ocioso();
    expect((await formDe(posts(f)[1])).get('senha')).toBe('segredo');
  });

  test('RN-FAT-18: depois da resposta (erro ou sucesso) a mutation não guarda arquivo nem senha', async () => {
    let n = 0;
    const f = await abrir({
      'POST /api/v1/faturas/importar': () =>
        n++ === 0
          ? respostaProblema(422, 'SENHA_PDF_INCORRETA', 'Senha do PDF incorreta.')
          : respostaJson(201, conferencia()),
    });
    const guardados = () =>
      f.queryClient
        .getMutationCache()
        .getAll()
        .filter((m) => m.state.variables !== undefined);
    await preencherEEnviar();
    await screen.findByLabelText('Senha do PDF');
    await ocioso();
    expect(guardados()).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Senha do PDF'), { target: { value: 'segredo' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Importar' }));
    });
    await ocioso();
    expect(posts(f)).toHaveLength(2);
    expect(guardados()).toHaveLength(0);
  });

  test('UC-10 A3: fatura existente pede confirmação e reenvia com substituir', async () => {
    let n = 0;
    const f = await abrir({
      'POST /api/v1/faturas/importar': () =>
        n++ === 0
          ? respostaProblema(409, 'FATURA_EXISTENTE', 'Já existe uma fatura.')
          : respostaJson(201, conferencia()),
    });
    await preencherEEnviar();
    expect(await screen.findByText(/Deseja substituir os itens\?/)).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Substituir itens' })),
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Substituir itens' }));
    });
    await ocioso();
    expect((await formDe(posts(f)[1])).get('substituir')).toBe('true');
  });

  test('HU-18 #5: fatura não reconhecida mostra o alerta', async () => {
    await abrir({
      'POST /api/v1/faturas/importar': () =>
        respostaProblema(422, 'FATURA_NAO_RECONHECIDA', 'Não reconhecida.'),
    });
    await preencherEEnviar();
    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain(
      'Não foi possível ler os itens desta fatura. Nada foi enviado a terceiros.',
    );
  });

  test('carregando e erro dos meios: esqueleto e Tentar de novo', async () => {
    abrirApp('/faturas/importar', {
      'GET /api/v1/meios-pagamento': () => respostaProblema(500, 'ERRO_INTERNO', 'Falha.'),
    });
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    expect(screen.queryByRole('radiogroup', { name: 'Cartão' })).toBeNull();
    await ocioso();
  });

  test('T2-O5 CA-I01: sem escolher o cartão, o erro aparece ligado ao grupo e nada é enviado', async () => {
    const f = await abrir();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Importar' }));
    });
    const grupo = screen.getByRole('radiogroup', { name: 'Cartão' });
    const id = grupo.getAttribute('aria-describedby') as string;
    expect(document.getElementById(id)?.textContent).toBe('Escolha o cartão.');
    expect(posts(f).length).toBe(0);
  });

  test('T2-O5 CA-I01: o cartão se escolhe com um toque e só aparecem cartões de crédito ativos', async () => {
    await abrir();
    const radios = screen.getAllByRole('radio').filter((r) => r.closest('[aria-label="Cartão"]'));
    expect(radios.map((r) => r.textContent)).toEqual(['C6 crédito']);
    fireEvent.click(radios[0] as HTMLElement);
    expect(radios[0]?.getAttribute('aria-checked')).toBe('true');
  });

  test('T2-O5 CA-I02: avançar de dezembro vai a janeiro do ano seguinte, em português', async () => {
    const f = await abrir({ 'POST /api/v1/faturas/importar': () => respostaJson(201, conferencia()) });
    const mes = screen.getByRole('group', { name: 'Mês da fatura' });
    expect(mes.textContent).toContain('dezembro de 2026');
    fireEvent.click(screen.getByRole('button', { name: 'Próximo mês' }));
    expect(mes.textContent).toContain('janeiro de 2027');
    fireEvent.click(screen.getByRole('radio', { name: 'C6 crédito' }));
    fireEvent.change(screen.getByLabelText('Arquivo PDF'), { target: { files: [pdf()] } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Importar' }));
    });
    await ocioso();
    expect((await formDe(posts(f)[0])).get('competencia')).toBe('2027-01');
  });

  test('T2-O5 CA-I03: o PDF escolhido mostra nome e tamanho', async () => {
    await abrir();
    fireEvent.change(screen.getByLabelText('Arquivo PDF'), { target: { files: [pdf()] } });
    expect(await screen.findByText(/fatura\.pdf · 5 B/)).toBeTruthy();
  });

  test('T2-O5 CA-I04: durante o envio a tela fica aria-busy e o segundo clique não envia de novo', async () => {
    let liberar: (r: Response) => void = () => {};
    const f = await abrir({
      'POST /api/v1/faturas/importar': () => new Promise<Response>((r) => (liberar = r)),
    });
    fireEvent.click(screen.getByRole('radio', { name: 'C6 crédito' }));
    fireEvent.change(screen.getByLabelText('Arquivo PDF'), { target: { files: [pdf()] } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Importar' }));
    });
    const botao = await screen.findByRole('button', { name: 'Lendo a fatura…' });
    expect(botao.closest('[aria-busy="true"]')).toBeTruthy();
    await act(async () => {
      fireEvent.click(botao);
    });
    expect(posts(f)).toHaveLength(1);
    await act(async () => {
      liberar(respostaJson(201, conferencia()));
    });
    await ocioso();
  });

  test('T2-O5 CA-I04: erro de leitura mostra a mensagem e Tentar de novo reenvia', async () => {
    let n = 0;
    const f = await abrir({
      'POST /api/v1/faturas/importar': () =>
        n++ === 0 ? respostaProblema(500, 'ERRO_INTERNO', 'x') : respostaJson(201, conferencia()),
    });
    await preencherEEnviar();
    const tentar = await screen.findByRole('button', { name: 'Tentar de novo' });
    await act(async () => {
      fireEvent.click(tentar);
    });
    await ocioso();
    expect(posts(f)).toHaveLength(2);
  });

  test('PDF acima de 10 MB: erro no campo, sem enviar', async () => {
    const f = await abrir();
    const grande = new File(['x'], 'fatura.pdf');
    Object.defineProperty(grande, 'size', { value: 10 * 1024 * 1024 + 1 });
    fireEvent.change(screen.getByLabelText('Arquivo PDF'), { target: { files: [grande] } });
    expect(screen.getByText('O PDF pode ter no máximo 10 MB.')).toBeTruthy();
    expect(posts(f).length).toBe(0);
  });

  test('HU-18 #3: senha incorreta mantém o campo, mostra o erro e foca', async () => {
    await abrir({
      'POST /api/v1/faturas/importar': () =>
        respostaProblema(422, 'SENHA_PDF_INCORRETA', 'Senha do PDF incorreta.'),
    });
    await preencherEEnviar();
    const campo = await screen.findByLabelText('Senha do PDF');
    expect(await screen.findByText('Senha do PDF incorreta.')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(campo));
  });
});
