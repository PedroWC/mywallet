import { describe, expect, test } from 'bun:test';
import { fireEvent, screen } from '@testing-library/react';
import {
  criarFetchFalso,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

function preencher(atual: string, nova: string, confirmacao = nova) {
  fireEvent.change(screen.getByLabelText('Senha atual'), { target: { value: atual } });
  fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: nova } });
  fireEvent.change(screen.getByLabelText('Confirme a senha'), { target: { value: confirmacao } });
  fireEvent.click(screen.getByRole('button', { name: 'Trocar senha' }));
}

describe('PaginaConfiguracoes', () => {
  test('HU-02 #4: SENHA_ATUAL_INCORRETA aparece ligada ao campo Senha atual', async () => {
    const f = criarFetchFalso({
      'PUT /api/v1/auth/senha': () =>
        respostaProblema(400, 'SENHA_ATUAL_INCORRETA', 'Senha atual incorreta.', {
          erros: [{ campo: 'senhaAtual', mensagem: 'Senha atual incorreta.' }],
        }),
    });
    renderizarComApp(undefined, {
      rota: '/mais/configuracoes',
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    await screen.findByRole('heading', { name: 'Segurança' });
    preencher('errada-errada', 'senha-bem-longa');
    const campo = screen.getByLabelText('Senha atual');
    const msg = await screen.findByText('Senha atual incorreta.');
    expect(campo.getAttribute('aria-describedby')).toBe(msg.id);
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    expect(f.chamadas[0]?.headers.get('Authorization')).toBe('Bearer t1');
  });

  test('204 mostra a confirmação e limpa o formulário', async () => {
    const f = criarFetchFalso({ 'PUT /api/v1/auth/senha': () => respostaJson(204) });
    renderizarComApp(undefined, {
      rota: '/mais/configuracoes',
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    await screen.findByRole('heading', { name: 'Segurança' });
    preencher('atual-atual-1', 'senha-bem-longa');
    expect(await screen.findByText('Senha alterada. As outras sessões foram encerradas.')).toBeTruthy();
    expect((screen.getByLabelText('Senha atual') as HTMLInputElement).value).toBe('');
    expect(JSON.parse(await (f.chamadas[0] as Request).text())).toEqual({
      senhaAtual: 'atual-atual-1',
      novaSenha: 'senha-bem-longa',
    });
  });

  test('nova senha curta não chama a API', async () => {
    const f = criarFetchFalso({});
    renderizarComApp(undefined, {
      rota: '/mais/configuracoes',
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    await screen.findByRole('heading', { name: 'Segurança' });
    preencher('atual-atual-1', '123456789');
    expect(await screen.findByText('A senha precisa ter ao menos 10 caracteres.')).toBeTruthy();
    expect(f.chamadas).toHaveLength(0);
  });

  test('Sair chama POST /auth/logout e vai para /entrar', async () => {
    const f = criarFetchFalso({ 'POST /api/v1/auth/logout': () => respostaJson(204) });
    renderizarComApp(undefined, {
      rota: '/mais/configuracoes',
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeTruthy();
    expect(f.chamadas.some((c) => c.method === 'POST' && c.url.endsWith('/api/v1/auth/logout'))).toBe(true);
  });

  test('Sair com logout falhando (rede fora) ainda limpa cache e vai para /entrar', async () => {
    const f = criarFetchFalso({
      'POST /api/v1/auth/logout': () => {
        throw new TypeError('rede fora');
      },
    });
    const { queryClient } = renderizarComApp(undefined, {
      rota: '/mais/configuracoes',
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    queryClient.setQueryData(['dado-privado'], { x: 1 });
    fireEvent.click(await screen.findByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeTruthy();
    expect(queryClient.getQueryData(['dado-privado'])).toBeUndefined();
  });
});
