import { describe, expect, test } from 'bun:test';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import {
  criarFetchFalso,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

function preencher(email = 'ana@exemplo.com', senha = 'senha-correta') {
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: senha } });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
}

/** A tela consulta o estado público do cadastro e da venda ao abrir; estes testes olham o login. */
const semConsultasPublicas = (chamadas: Request[]) =>
  chamadas.filter((c) => !/\/(cadastro\/estado|planos)$/.test(c.url));

describe('PaginaEntrar', () => {
  test('HU-01 #2: 401 mostra alerta com a mensagem literal', async () => {
    const f = criarFetchFalso({
      'POST /api/v1/auth/login': () =>
        respostaProblema(401, 'CREDENCIAIS_INVALIDAS', 'E-mail ou senha inválidos.'),
    });
    renderizarComApp(undefined, { rota: '/entrar', fetch: f.fetch, sessaoInicial: null });
    await screen.findByRole('heading', { name: 'Entrar' });
    preencher();
    expect((await screen.findByRole('alert')).textContent).toContain('E-mail ou senha inválidos.');
    expect(f.chamadas[0]?.headers.get('Authorization')).toBeNull();
  });

  test('429 do limite por IP mostra mensagem própria', async () => {
    const f = criarFetchFalso({
      'POST /api/v1/auth/login': () =>
        respostaProblema(429, 'MUITAS_REQUISICOES', 'Muitas requisições. Tente de novo em instantes.'),
    });
    renderizarComApp(undefined, { rota: '/entrar', fetch: f.fetch, sessaoInicial: null });
    await screen.findByRole('heading', { name: 'Entrar' });
    preencher();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Muitas tentativas. Tente de novo em instantes.',
    );
  });

  test('HU-01 #4: 403 CONTA_SUSPENSA', async () => {
    const f = criarFetchFalso({
      'POST /api/v1/auth/login': () => respostaProblema(403, 'CONTA_SUSPENSA', 'x'),
    });
    renderizarComApp(undefined, { rota: '/entrar', fetch: f.fetch, sessaoInicial: null });
    await screen.findByRole('heading', { name: 'Entrar' });
    preencher();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Acesso suspenso. Fale com o administrador.',
    );
  });

  test('HU-01 #3: 423 mostra contagem mm:ss e desabilita o botão', async () => {
    const f = criarFetchFalso({
      'POST /api/v1/auth/login': () =>
        respostaProblema(423, 'LOGIN_BLOQUEADO_TEMPORARIAMENTE', 'x', { segundosRestantes: 900 }),
    });
    renderizarComApp(undefined, { rota: '/entrar', fetch: f.fetch, sessaoInicial: null });
    await screen.findByRole('heading', { name: 'Entrar' });
    preencher();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Muitas tentativas. Tente de novo em 15:00.',
    );
    expect((screen.getByRole('button', { name: 'Entrar' }) as HTMLButtonElement).disabled).toBe(true);
  });

  test('423 desconta 1 s por segundo e reabilita ao zerar', async () => {
    const f = criarFetchFalso({
      'POST /api/v1/auth/login': () =>
        respostaProblema(423, 'LOGIN_BLOQUEADO_TEMPORARIAMENTE', 'x', { segundosRestantes: 2 }),
    });
    renderizarComApp(undefined, { rota: '/entrar', fetch: f.fetch, sessaoInicial: null });
    await screen.findByRole('heading', { name: 'Entrar' });
    preencher();
    expect((await screen.findByRole('alert')).textContent).toContain('00:02');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('00:01'), { timeout: 2500 });
    await waitFor(
      () => {
        expect((screen.getByRole('button', { name: 'Entrar' }) as HTMLButtonElement).disabled).toBe(false);
      },
      { timeout: 2500 },
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('HU-01 #1: 200 leva para /mes', async () => {
    const f = criarFetchFalso({ 'POST /api/v1/auth/login': () => respostaJson(200, sessaoDto('USER')) });
    renderizarComApp(undefined, { rota: '/entrar', fetch: f.fetch, sessaoInicial: null });
    await screen.findByRole('heading', { name: 'Entrar' });
    preencher();
    expect(await screen.findByRole('heading', { name: 'Mês' })).toBeTruthy();
    expect(JSON.parse((await semConsultasPublicas(f.chamadas)[0]?.text()) ?? '{}')).toEqual({
      email: 'ana@exemplo.com',
      senha: 'senha-correta',
    });
  });

  test('após login volta ao destino gravado em state.de', async () => {
    const f = criarFetchFalso({ 'POST /api/v1/auth/login': () => respostaJson(200, sessaoDto('USER')) });
    renderizarComApp(undefined, {
      rota: { pathname: '/entrar', state: { de: { pathname: '/faturas' } } },
      fetch: f.fetch,
      sessaoInicial: null,
    });
    await screen.findByRole('heading', { name: 'Entrar' });
    preencher();
    expect(await screen.findByRole('heading', { name: 'Faturas' })).toBeTruthy();
  });

  test('HU-27 #2: sessão encerrada por exclusão mostra o aviso; login seguinte o remove', async () => {
    const f = criarFetchFalso({ 'POST /api/v1/auth/login': () => respostaJson(200, sessaoDto('USER')) });
    const { sessao } = renderizarComApp(undefined, { rota: '/entrar', fetch: f.fetch, sessaoInicial: null });
    await screen.findByRole('heading', { name: 'Entrar' });
    expect(screen.queryByText('Sua conta foi excluída.')).toBeNull();
    act(() => sessao.limpar({ motivo: 'conta-excluida' }));
    expect(await screen.findByText('Sua conta foi excluída.')).toBeTruthy();
    act(() => sessao.definir(sessaoDto('USER')));
    expect(sessao.obter().status).toBe('autenticado');
  });

  test('HU-27 #2: o aviso de conta excluída é consumido uma vez e não volta ao navegar entre telas anônimas', async () => {
    const { sessao } = renderizarComApp(undefined, {
      rota: '/entrar',
      fetch: criarFetchFalso({}).fetch,
      sessaoInicial: null,
    });
    await screen.findByRole('heading', { name: 'Entrar' });
    act(() => sessao.limpar({ motivo: 'conta-excluida' }));
    expect(await screen.findByText('Sua conta foi excluída.')).toBeTruthy();
    expect(sessao.obter()).toEqual({ status: 'anonimo' });
    fireEvent.click(screen.getByRole('link', { name: 'Esqueci minha senha' }));
    await screen.findByRole('heading', { name: 'Esqueci minha senha' });
    fireEvent.click(screen.getByRole('link', { name: 'Entrar' }));
    await screen.findByRole('heading', { name: 'Entrar' });
    expect(screen.queryByText('Sua conta foi excluída.')).toBeNull();
  });

  test('campos vazios mostram erro em pt-BR ligado ao campo e não chamam a API', async () => {
    const f = criarFetchFalso({});
    renderizarComApp(undefined, { rota: '/entrar', fetch: f.fetch, sessaoInicial: null });
    await screen.findByRole('heading', { name: 'Entrar' });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    const senha = screen.getByLabelText('Senha');
    await waitFor(() => expect(senha.getAttribute('aria-invalid')).toBe('true'));
    const id = senha.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(id)?.textContent).toBe('Informe a senha.');
    expect(semConsultasPublicas(f.chamadas)).toHaveLength(0);
  });

  test('link Esqueci minha senha aponta para /esqueci-senha', async () => {
    renderizarComApp(undefined, { rota: '/entrar', fetch: criarFetchFalso({}).fetch, sessaoInicial: null });
    const link = await screen.findByRole('link', { name: 'Esqueci minha senha' });
    expect(link.getAttribute('href')).toBe('/esqueci-senha');
  });

  test('contador do bloqueio fica em elemento aria-live="off" dentro do alerta', async () => {
    const f = criarFetchFalso({
      'POST /api/v1/auth/login': () =>
        respostaProblema(423, 'LOGIN_BLOQUEADO_TEMPORARIAMENTE', 'x', { segundosRestantes: 900 }),
    });
    renderizarComApp(undefined, { rota: '/entrar', fetch: f.fetch, sessaoInicial: null });
    await screen.findByRole('heading', { name: 'Entrar' });
    preencher();
    const alerta = await screen.findByRole('alert');
    expect(alerta.querySelector('[aria-live="off"]')?.textContent).toBe('15:00');
  });

  test('login limpa o cache', async () => {
    const f = criarFetchFalso({ 'POST /api/v1/auth/login': () => respostaJson(200, sessaoDto('USER')) });
    const { queryClient } = renderizarComApp(undefined, {
      rota: '/entrar',
      fetch: f.fetch,
      sessaoInicial: null,
    });
    queryClient.setQueryData(['resto'], 1);
    await screen.findByRole('heading', { name: 'Entrar' });
    preencher();
    await screen.findByRole('heading', { name: 'Mês' });
    expect(queryClient.getQueryData(['resto'])).toBeUndefined();
  });
});
