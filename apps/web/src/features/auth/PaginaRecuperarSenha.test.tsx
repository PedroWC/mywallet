import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { criarFetchFalso, renderizarComApp, respostaJson, respostaProblema } from '../../../test/utilitarios';

const TOKEN = 'B'.repeat(43);
const MSG = 'Se o e-mail estiver cadastrado, você vai receber um link para criar uma nova senha.';

describe('PaginaEsqueciSenha', () => {
  test('HU-02 #1: após o envio mostra sempre a mesma mensagem', async () => {
    const f = criarFetchFalso({
      'POST /api/v1/auth/senha/esqueci': () => respostaJson(202, { mensagem: MSG }),
    });
    renderizarComApp(undefined, { rota: '/esqueci-senha', fetch: f.fetch, sessaoInicial: null });
    fireEvent.change(await screen.findByLabelText('E-mail'), { target: { value: 'ana@exemplo.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar link' }));
    expect((await screen.findByRole('status')).textContent).toContain(MSG);
    expect(JSON.parse(await (f.chamadas[0] as Request).text())).toEqual({ email: 'ana@exemplo.com' });
  });

  test('e-mail inválido não chama a API', async () => {
    const f = criarFetchFalso({});
    renderizarComApp(undefined, { rota: '/esqueci-senha', fetch: f.fetch, sessaoInicial: null });
    fireEvent.change(await screen.findByLabelText('E-mail'), { target: { value: 'ana@' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar link' }));
    expect(await screen.findByText('E-mail inválido.')).toBeTruthy();
    expect(f.chamadas).toHaveLength(0);
  });
});

describe('PaginaRedefinirSenha', () => {
  test('HU-02 #3: GET 404 mostra link inválido e Pedir outro link', async () => {
    const f = criarFetchFalso({
      [`GET /api/v1/auth/senha/redefinir/${TOKEN}`]: () => respostaProblema(404, 'LINK_INVALIDO', 'x'),
    });
    renderizarComApp(undefined, { rota: `/redefinir-senha/${TOKEN}`, fetch: f.fetch, sessaoInicial: null });
    expect(await screen.findByText('Este link é inválido, expirou ou já foi usado.')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Pedir outro link' });
    expect(link.getAttribute('href')).toBe('/esqueci-senha');
    expect(screen.queryByLabelText('Nova senha')).toBeNull();
  });

  test('link válido: redefine e mostra sucesso com link Entrar', async () => {
    const f = criarFetchFalso({
      [`GET /api/v1/auth/senha/redefinir/${TOKEN}`]: () => respostaJson(204),
      'POST /api/v1/auth/senha/redefinir': () => respostaJson(204),
    });
    renderizarComApp(undefined, { rota: `/redefinir-senha/${TOKEN}`, fetch: f.fetch, sessaoInicial: null });
    fireEvent.change(await screen.findByLabelText('Nova senha'), { target: { value: 'senha-bem-longa' } });
    fireEvent.change(screen.getByLabelText('Confirme a senha'), { target: { value: 'senha-bem-longa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Redefinir senha' }));
    expect(await screen.findByText('Senha redefinida. Entre com a nova senha.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Entrar' }).getAttribute('href')).toBe('/entrar');
    const post = f.chamadas.find((c) => c.method === 'POST') as Request;
    expect(JSON.parse(await post.text())).toEqual({ token: TOKEN, novaSenha: 'senha-bem-longa' });
  });

  test('confirmação diferente não chama a API', async () => {
    const f = criarFetchFalso({ [`GET /api/v1/auth/senha/redefinir/${TOKEN}`]: () => respostaJson(204) });
    renderizarComApp(undefined, { rota: `/redefinir-senha/${TOKEN}`, fetch: f.fetch, sessaoInicial: null });
    fireEvent.change(await screen.findByLabelText('Nova senha'), { target: { value: 'senha-bem-longa' } });
    fireEvent.change(screen.getByLabelText('Confirme a senha'), { target: { value: 'outra-senha-longa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Redefinir senha' }));
    expect(await screen.findByText('As senhas não conferem.')).toBeTruthy();
    await waitFor(() => expect(f.chamadas.filter((c) => c.method === 'POST')).toHaveLength(0));
  });

  test('POST com link vencido troca o formulário pela mensagem de link inválido', async () => {
    const f = criarFetchFalso({
      [`GET /api/v1/auth/senha/redefinir/${TOKEN}`]: () => respostaJson(204),
      'POST /api/v1/auth/senha/redefinir': () => respostaProblema(404, 'LINK_INVALIDO', 'x'),
    });
    renderizarComApp(undefined, { rota: `/redefinir-senha/${TOKEN}`, fetch: f.fetch, sessaoInicial: null });
    fireEvent.change(await screen.findByLabelText('Nova senha'), { target: { value: 'senha-bem-longa' } });
    fireEvent.change(screen.getByLabelText('Confirme a senha'), { target: { value: 'senha-bem-longa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Redefinir senha' }));
    expect(await screen.findByText('Este link é inválido, expirou ou já foi usado.')).toBeTruthy();
  });

  test('429 ao validar o link mostra erro genérico com Tentar de novo, não "link inválido"', async () => {
    const f = criarFetchFalso({
      [`GET /api/v1/auth/senha/redefinir/${TOKEN}`]: () => respostaProblema(429, 'MUITAS_REQUISICOES', 'x'),
    });
    renderizarComApp(undefined, { rota: `/redefinir-senha/${TOKEN}`, fetch: f.fetch, sessaoInicial: null });
    expect(await screen.findByText('Algo deu errado.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    expect(screen.queryByText('Este link é inválido, expirou ou já foi usado.')).toBeNull();
  });
});
