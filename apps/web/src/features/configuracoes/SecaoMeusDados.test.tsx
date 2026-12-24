import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import {
  criarFetchFalso,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

const salvar = mock((_c: Blob, _n: string) => {});
mock.module('../../lib/salvar-arquivo', () => ({ salvarArquivo: salvar }));

const PREFS = {
  toleranciaDias: 3,
  fuso: 'America/Campo_Grande',
  modoOrcamento: false,
  incluirTerceirosNoSaldo: true,
  usarLlm: false,
  convencaoCompetencia: 'FIM_CICLO',
  pctNecessidades: 50,
  pctDesejos: 30,
  pctPoupanca: 20,
};
const base = {
  'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
  'GET /api/v1/tokens-api': () => respostaJson(200, { itens: [] }),
  'GET /api/v1/auth/sessoes': () => respostaJson(200, { itens: [] }),
};
const arquivo = (nome: string | null = 'extrato-meus-dados-2026-12-15.json') =>
  new Response('{"a":1}', {
    status: 200,
    headers: nome ? { 'Content-Disposition': `attachment; filename="${nome}"` } : {},
  });

async function abrir(rotas: Parameters<typeof criarFetchFalso>[0]) {
  const f = criarFetchFalso({ ...base, ...rotas });
  const r = renderizarComApp(undefined, {
    rota: '/mais/configuracoes/meus-dados',
    fetch: f.fetch,
    sessaoInicial: sessaoDto('USER'),
  });
  await screen.findByRole('heading', { name: 'Meus dados', level: 2 });
  return { f, ...r };
}

const abrirExclusao = () => fireEvent.click(screen.getByRole('button', { name: 'Excluir minha conta' }));
const senha = (v: string) => fireEvent.change(screen.getByLabelText('Senha'), { target: { value: v } });
const confirmar = () => fireEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));

describe('SecaoMeusDados', () => {
  beforeEach(() => salvar.mockClear());

  test('HU-27 #1: exporta, salva com o nome do servidor e anuncia', async () => {
    const { f } = await abrir({ 'GET /api/v1/eu/exportacao': () => arquivo() });
    fireEvent.click(screen.getByRole('button', { name: 'Exportar meus dados' }));
    expect(await screen.findByText('Arquivo gerado.')).toBeTruthy();
    expect(salvar).toHaveBeenCalledTimes(1);
    expect(salvar.mock.calls[0]?.[1]).toBe('extrato-meus-dados-2026-12-15.json');
    const url = f.chamadas.find((c) => c.url.includes('exportacao'))?.url ?? '';
    expect(new URL(url).search).toBe('');
  });

  test('sem nome no cabeçalho usa extrato-meus-dados.json', async () => {
    await abrir({ 'GET /api/v1/eu/exportacao': () => arquivo(null) });
    fireEvent.click(screen.getByRole('button', { name: 'Exportar meus dados' }));
    await screen.findByText('Arquivo gerado.');
    expect(salvar.mock.calls[0]?.[1]).toBe('extrato-meus-dados.json');
  });

  test('erro de rede mostra alerta e Tentar de novo repete', async () => {
    let n = 0;
    await abrir({
      'GET /api/v1/eu/exportacao': () => {
        if (n++ === 0) throw new TypeError('rede');
        return arquivo();
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Exportar meus dados' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Algo deu errado.');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Arquivo gerado.')).toBeTruthy();
    expect(salvar).toHaveBeenCalledTimes(1);
  });

  test('429 mostra a mensagem do limite por hora', async () => {
    await abrir({
      'GET /api/v1/eu/exportacao': () => respostaProblema(429, 'LIMITE_EXCEDIDO', 'detalhe do servidor'),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Exportar meus dados' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Você já exportou várias vezes nesta hora',
    );
    expect(salvar).not.toHaveBeenCalled();
  });

  test('HU-27 #2: confirmação inline foca o campo Senha, mostra o aviso e Cancelar devolve o foco', async () => {
    await abrir({});
    const gatilho = screen.getByRole('button', { name: 'Excluir minha conta' });
    fireEvent.click(gatilho);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(
      screen.getByText(
        'Isto apaga de forma definitiva todos os seus cadastros, lançamentos, faturas e acertos. Não é possível desfazer.',
      ),
    ).toBeTruthy();
    const campo = screen.getByLabelText('Senha') as HTMLInputElement;
    expect(campo.getAttribute('autocomplete')).toBe('current-password');
    await waitFor(() => expect(document.activeElement === campo).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(document.activeElement === screen.getByRole('button', { name: 'Excluir minha conta' })).toBe(
        true,
      ),
    );
  });

  test('Tab e Shift+Tab ficam presos no diálogo', async () => {
    await abrir({});
    abrirExclusao();
    const dialogo = screen.getByRole('dialog');
    const campo = screen.getByLabelText('Senha');
    const cancelar = screen.getByRole('button', { name: 'Cancelar' });
    cancelar.focus();
    fireEvent.keyDown(dialogo, { key: 'Tab' });
    expect(document.activeElement === campo).toBe(true);
    fireEvent.keyDown(dialogo, { key: 'Tab', shiftKey: true });
    expect(document.activeElement === cancelar).toBe(true);
  });

  test('Esc é ignorado durante o envio', async () => {
    let liberar = () => {};
    await abrir({
      'POST /api/v1/auth/conta/excluir': () =>
        new Promise<Response>((r) => {
          liberar = () => r(respostaProblema(400, 'SENHA_INCORRETA', 'x'));
        }),
    });
    abrirExclusao();
    senha('qualquer-coisa');
    confirmar();
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Cancelar' }) as HTMLButtonElement).disabled).toBe(true),
    );
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeTruthy();
    await act(async () => liberar());
    await screen.findByRole('alert');
  });

  test('Esc fecha o diálogo', async () => {
    await abrir({});
    abrirExclusao();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('senha vazia mostra Informe a senha. sem chamar a API', async () => {
    const { f } = await abrir({});
    abrirExclusao();
    confirmar();
    const campo = screen.getByLabelText('Senha');
    await waitFor(() => expect(campo.getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById(campo.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Informe a senha.',
    );
    expect(f.chamadas.some((c) => c.method === 'POST')).toBe(false);
  });

  test('SENHA_INCORRETA fica ligada ao campo', async () => {
    await abrir({
      'POST /api/v1/auth/conta/excluir': () =>
        respostaProblema(400, 'SENHA_INCORRETA', 'Senha incorreta.', {
          erros: [{ campo: 'senha', mensagem: 'Senha incorreta.' }],
        }),
    });
    abrirExclusao();
    senha('errada-errada');
    confirmar();
    const msg = await screen.findByText('Senha incorreta.');
    const campo = screen.getByLabelText('Senha');
    expect(campo.getAttribute('aria-describedby')).toBe(msg.id);
    expect(campo.getAttribute('aria-invalid')).toBe('true');
  });

  test('423 desabilita o botão com a contagem', async () => {
    await abrir({
      'POST /api/v1/auth/conta/excluir': () =>
        respostaProblema(423, 'CONTA_BLOQUEADA', 'x', { segundosRestantes: 90 }),
    });
    abrirExclusao();
    senha('qualquer-coisa');
    confirmar();
    await screen.findByText('01:30');
    await waitFor(() => expect(document.activeElement === screen.getByLabelText('Senha')).toBe(true));
    expect(
      (screen.getByRole('button', { name: 'Excluir definitivamente' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  test('ULTIMO_ADMIN mostra a mensagem-chave', async () => {
    await abrir({
      'POST /api/v1/auth/conta/excluir': () => respostaProblema(422, 'ULTIMO_ADMIN', 'outra'),
    });
    abrirExclusao();
    senha('qualquer-coisa');
    confirmar();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'O sistema precisa de ao menos um administrador ativo.',
    );
  });

  test('sucesso: limpa a sessão, vai a /entrar com o aviso e não refaz consultas (401 em qualquer GET)', async () => {
    let posts = 0;
    const f = criarFetchFalso({
      // Qualquer consulta refeita depois da exclusão levaria um 401 e ficaria registrada em `chamadas`.
      'GET /api/v1/preferencias': () => respostaProblema(401, 'NAO_AUTENTICADO', 'x'),
      'GET /api/v1/auth/sessoes': () => respostaProblema(401, 'NAO_AUTENTICADO', 'x'),
      'POST /api/v1/auth/conta/excluir': () => {
        posts++;
        return respostaJson(204);
      },
      'POST /api/v1/auth/refresh': () => respostaProblema(401, 'SESSAO_INVALIDA', 'x'),
    });
    const { sessao } = renderizarComApp(undefined, {
      rota: '/mais/configuracoes/meus-dados',
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    await screen.findByRole('heading', { name: 'Meus dados', level: 2 });
    abrirExclusao();
    senha('senha-correta');
    confirmar();
    expect(await screen.findByText('Sua conta foi excluída.')).toBeTruthy();
    // A tela de entrada mostrou o aviso e consumiu o motivo (não reaparece entre telas anônimas).
    expect(sessao.obter()).toEqual({ status: 'anonimo' });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(posts).toBe(1);
    expect(sessao.obter().status).toBe('anonimo');
    expect(screen.queryByText('Sua sessão expirou. Entre novamente.')).toBeNull();
    // Meus dados não consulta nada, e a exclusão não dispara consulta com a sessão antiga depois. O estado do
    // cadastro e o da venda são da tela de entrada: públicos e sem credencial.
    const consultas = f.chamadas.filter((c) => c.method === 'GET');
    expect(consultas.filter((c) => !/\/(cadastro\/estado|planos)$/.test(c.url))).toHaveLength(0);
    expect(consultas.every((c) => c.headers.get('Authorization') === null)).toBe(true);
  });
});
