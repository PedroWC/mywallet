import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import {
  criarFetchFalso,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

const TOKEN = 'A'.repeat(43);
const convite = () => respostaJson(200, { email: 'nova@exemplo.com', papel: 'USER' });

function preencher(nome: string, senha: string, confirmacao: string) {
  fireEvent.change(screen.getByLabelText('Nome'), { target: { value: nome } });
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: senha } });
  fireEvent.change(screen.getByLabelText('Confirme a senha'), { target: { value: confirmacao } });
  fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
}

describe('PaginaAceitarConvite', () => {
  test('HU-04 #1: convite válido mostra e-mail só leitura e os campos', async () => {
    const f = criarFetchFalso({ [`GET /api/v1/convites/${TOKEN}`]: convite });
    renderizarComApp(undefined, { rota: `/convite/${TOKEN}`, fetch: f.fetch, sessaoInicial: null });
    expect(await screen.findByText('nova@exemplo.com')).toBeTruthy();
    expect(screen.queryByLabelText('E-mail')).toBeNull();
    expect(screen.getByLabelText('Nome')).toBeTruthy();
    expect(screen.getByLabelText('Senha')).toBeTruthy();
    expect(screen.getByLabelText('Confirme a senha')).toBeTruthy();
    expect(f.chamadas[0]?.headers.get('Authorization')).toBeNull();
  });

  test('HU-04 #4: 404 mostra mensagem e nenhum formulário', async () => {
    const f = criarFetchFalso({
      [`GET /api/v1/convites/${TOKEN}`]: () => respostaProblema(404, 'CONVITE_INVALIDO', 'x'),
    });
    renderizarComApp(undefined, { rota: `/convite/${TOKEN}`, fetch: f.fetch, sessaoInicial: null });
    expect(
      await screen.findByText('Este convite é inválido, expirou, foi revogado ou já foi usado.'),
    ).toBeTruthy();
    expect(screen.getByText('Peça um novo convite ao administrador.')).toBeTruthy();
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Criar conta' })).toBeNull();
  });

  test('senha de 9 caracteres: erro ligado ao campo e nenhuma chamada a /aceitar', async () => {
    const f = criarFetchFalso({ [`GET /api/v1/convites/${TOKEN}`]: convite });
    renderizarComApp(undefined, { rota: `/convite/${TOKEN}`, fetch: f.fetch, sessaoInicial: null });
    await screen.findByText('nova@exemplo.com');
    preencher('Nova', '123456789', '123456789');
    const senha = screen.getByLabelText('Senha');
    await waitFor(() => expect(senha.getAttribute('aria-invalid')).toBe('true'));
    const id = senha.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(id)?.textContent).toBe('A senha precisa ter ao menos 10 caracteres.');
    expect(f.chamadas.some((c) => c.url.endsWith('/aceitar'))).toBe(false);
  });

  test('confirmação diferente: As senhas não conferem.', async () => {
    const f = criarFetchFalso({ [`GET /api/v1/convites/${TOKEN}`]: convite });
    renderizarComApp(undefined, { rota: `/convite/${TOKEN}`, fetch: f.fetch, sessaoInicial: null });
    await screen.findByText('nova@exemplo.com');
    preencher('Nova', 'senha-bem-longa', 'outra-senha-longa');
    expect(await screen.findByText('As senhas não conferem.')).toBeTruthy();
    expect(f.chamadas.some((c) => c.url.endsWith('/aceitar'))).toBe(false);
  });

  test('HU-04 #2: 201 leva a /mes', async () => {
    const f = criarFetchFalso({
      [`GET /api/v1/convites/${TOKEN}`]: convite,
      [`POST /api/v1/convites/${TOKEN}/aceitar`]: () => respostaJson(201, sessaoDto('USER')),
    });
    renderizarComApp(undefined, { rota: `/convite/${TOKEN}`, fetch: f.fetch, sessaoInicial: null });
    await screen.findByText('nova@exemplo.com');
    preencher('Nova', 'senha-bem-longa', 'senha-bem-longa');
    expect(await screen.findByRole('heading', { name: 'Mês' })).toBeTruthy();
    const post = f.chamadas.find((c) => c.method === 'POST');
    expect(JSON.parse(await (post as Request).text())).toEqual({ nome: 'Nova', senha: 'senha-bem-longa' });
  });

  test('aceite concorrente (404 no POST) troca o formulário pela mensagem de convite inválido', async () => {
    const f = criarFetchFalso({
      [`GET /api/v1/convites/${TOKEN}`]: convite,
      [`POST /api/v1/convites/${TOKEN}/aceitar`]: () => respostaProblema(404, 'CONVITE_INVALIDO', 'x'),
    });
    renderizarComApp(undefined, { rota: `/convite/${TOKEN}`, fetch: f.fetch, sessaoInicial: null });
    await screen.findByText('nova@exemplo.com');
    preencher('Nova', 'senha-bem-longa', 'senha-bem-longa');
    expect(
      await screen.findByText('Este convite é inválido, expirou, foi revogado ou já foi usado.'),
    ).toBeTruthy();
  });

  test('aceite com outra sessão aberta limpa o cache do usuário anterior', async () => {
    const f = criarFetchFalso({
      [`GET /api/v1/convites/${TOKEN}`]: convite,
      [`POST /api/v1/convites/${TOKEN}/aceitar`]: () =>
        respostaJson(201, {
          ...sessaoDto('USER', 't9'),
          usuario: {
            id: '2',
            nome: 'Nova',
            email: 'nova@exemplo.com',
            papel: 'USER',
            aceiteNecessario: false,
          },
        }),
    });
    const { queryClient } = renderizarComApp(undefined, {
      rota: `/convite/${TOKEN}`,
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    queryClient.setQueryData(['dado-privado'], { x: 1 });
    await screen.findByText('nova@exemplo.com');
    preencher('Nova', 'senha-bem-longa', 'senha-bem-longa');
    expect(await screen.findByRole('heading', { name: 'Mês' })).toBeTruthy();
    expect(queryClient.getQueryData(['dado-privado'])).toBeUndefined();
  });

  test('429 ao consultar o convite mostra erro genérico com Tentar de novo, não "convite inválido"', async () => {
    const f = criarFetchFalso({
      [`GET /api/v1/convites/${TOKEN}`]: () => respostaProblema(429, 'MUITAS_REQUISICOES', 'x'),
    });
    renderizarComApp(undefined, { rota: `/convite/${TOKEN}`, fetch: f.fetch, sessaoInicial: null });
    expect(await screen.findByText('Algo deu errado.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    expect(screen.queryByText('Este convite é inválido, expirou, foi revogado ou já foi usado.')).toBeNull();
  });
});
