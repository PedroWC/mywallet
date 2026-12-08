import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import {
  criarFetchFalso,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

const USUARIOS = {
  itens: [
    {
      id: '2',
      nome: 'Ana',
      email: 'ana@x.com',
      papel: 'USER',
      status: 'BLOQUEADO',
      ultimoAcessoEm: '2026-12-07T12:12:00Z',
    },
    { id: '3', nome: 'Léo', email: 'leo@x.com', papel: 'ADMIN', status: 'ATIVO', ultimoAcessoEm: null },
  ],
};
const ROTA = '/mais/admin/usuarios';

function abrir(rotas: Parameters<typeof criarFetchFalso>[0]) {
  const f = criarFetchFalso({ 'GET /api/v1/admin/usuarios': () => respostaJson(200, USUARIOS), ...rotas });
  renderizarComApp(undefined, { rota: ROTA, fetch: f.fetch, sessaoInicial: sessaoDto('ADMIN') });
  return f;
}

describe('PaginaUsuarios (S-23)', () => {
  test('lista dados de conta, aviso de privacidade e nenhum valor monetário', async () => {
    abrir({});
    expect(await screen.findByText('Ana · Usuário · Bloqueado')).toBeTruthy();
    expect(screen.getByText('Último acesso: 07/12/2026 08:12')).toBeTruthy();
    expect(screen.getByText('Nunca acessou')).toBeTruthy();
    expect(screen.getByText('Dados financeiros não ficam visíveis ao administrador.')).toBeTruthy();
    expect(document.body.textContent).not.toContain('R$');
    expect(screen.queryByText(/Excluir/)).toBeNull();
  });

  test('bloquear pede confirmação inline e chama a API', async () => {
    const f = abrir({
      'POST /api/v1/admin/usuarios/3/bloquear': () => respostaJson(200, { ...USUARIOS.itens[1] }),
    });
    await screen.findByText('Léo · Administrador · Ativo');
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Léo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear' }));
    expect(screen.getByText('Bloquear Léo? As sessões serão encerradas.')).toBeTruthy();
    expect(f.chamadas.some((c) => c.method === 'POST')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() =>
      expect(
        f.chamadas.some((c) => c.method === 'POST' && c.url.endsWith('/admin/usuarios/3/bloquear')),
      ).toBe(true),
    );
  });

  test('ULTIMO_ADMIN aparece em alerta', async () => {
    abrir({
      'POST /api/v1/admin/usuarios/3/bloquear': () =>
        respostaProblema(422, 'ULTIMO_ADMIN', 'mensagem diferente do servidor'),
    });
    await screen.findByText('Léo · Administrador · Ativo');
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Léo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'O sistema precisa de ao menos um administrador ativo.',
    );
  });

  test('desbloquear e alterar papel chamam as rotas certas', async () => {
    const f = abrir({
      'POST /api/v1/admin/usuarios/2/desbloquear': () => respostaJson(200, USUARIOS.itens[0]),
      'PUT /api/v1/admin/usuarios/2/papel': () => respostaJson(200, USUARIOS.itens[0]),
    });
    await screen.findByText('Ana · Usuário · Bloqueado');
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Desbloquear' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.url.endsWith('/usuarios/2/desbloquear'))).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tornar administrador' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(true));
    const put = f.chamadas.find((c) => c.method === 'PUT');
    expect(JSON.parse((await put?.text()) ?? '{}')).toEqual({ papel: 'ADMIN' });
  });

  test('link de redefinição é exibido com Copiar link', async () => {
    abrir({
      'POST /api/v1/admin/usuarios/3/link-redefinicao': () =>
        respostaJson(201, {
          link: 'https://app/redefinir?t=abc',
          expiraEm: '2026-12-08T13:00:00Z',
          emailEnviado: false,
        }),
    });
    await screen.findByText('Léo · Administrador · Ativo');
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Léo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Link de redefinição' }));
    expect(await screen.findByText('https://app/redefinir?t=abc')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copiar link' })).toBeTruthy();
  });

  test('link recusado para usuário bloqueado mostra mensagem', async () => {
    abrir({
      'POST /api/v1/admin/usuarios/2/link-redefinicao': () => respostaProblema(403, 'CONTA_SUSPENSA', 'x'),
    });
    await screen.findByText('Ana · Usuário · Bloqueado');
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Link de redefinição' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Não é possível gerar link de redefinição para usuário bloqueado.',
    );
  });

  test('500 mostra erro e Tentar de novo refaz o GET', async () => {
    let n = 0;
    const f = abrir({
      'GET /api/v1/admin/usuarios': () => {
        n += 1;
        return n === 1 ? respostaProblema(500, 'ERRO_INTERNO', 'x') : respostaJson(200, USUARIOS);
      },
    });
    expect(await screen.findByText('Algo deu errado.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Ana · Usuário · Bloqueado')).toBeTruthy();
    expect(f.chamadas.filter((c) => c.method === 'GET' && c.url.endsWith('/admin/usuarios'))).toHaveLength(2);
  });

  function comListaMutavel(
    rota: string,
    aplicar: (u: Record<string, unknown>) => Record<string, unknown>,
    alvo = 0,
  ) {
    let lista = USUARIOS.itens.map((u) => ({ ...u }));
    let gets = 0;
    const f = criarFetchFalso({
      'GET /api/v1/admin/usuarios': () => {
        gets += 1;
        return respostaJson(200, { itens: lista });
      },
      [rota]: () => {
        lista = lista.map((u, i) => (i === alvo ? (aplicar(u) as (typeof lista)[number]) : u));
        return respostaJson(200, lista[alvo]);
      },
    });
    renderizarComApp(undefined, { rota: ROTA, fetch: f.fetch, sessaoInicial: sessaoDto('ADMIN') });
    return { gets: () => gets };
  }

  test('desbloquear refaz o GET e mostra o novo status', async () => {
    const m = comListaMutavel('POST /api/v1/admin/usuarios/2/desbloquear', (u) => ({
      ...u,
      status: 'ATIVO',
    }));
    await screen.findByText('Ana · Usuário · Bloqueado');
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Desbloquear' }));
    expect(await screen.findByText('Ana · Usuário · Ativo')).toBeTruthy();
    expect(m.gets()).toBe(2);
  });

  test('bloquear refaz o GET e mostra o novo status', async () => {
    const m = comListaMutavel(
      'POST /api/v1/admin/usuarios/3/bloquear',
      (u) => ({ ...u, status: 'BLOQUEADO' }),
      1,
    );
    await screen.findByText('Léo · Administrador · Ativo');
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Léo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Léo · Administrador · Bloqueado')).toBeTruthy();
    expect(m.gets()).toBe(2);
  });

  test('alterar papel refaz o GET e mostra o novo papel', async () => {
    const m = comListaMutavel('PUT /api/v1/admin/usuarios/2/papel', (u) => ({ ...u, papel: 'ADMIN' }));
    await screen.findByText('Ana · Usuário · Bloqueado');
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tornar administrador' }));
    expect(await screen.findByText('Ana · Administrador · Bloqueado')).toBeTruthy();
    expect(m.gets()).toBe(2);
  });

  test('botões ficam desabilitados enquanto a mutação está pendente', async () => {
    let liberar: () => void = () => {};
    abrir({
      'POST /api/v1/admin/usuarios/2/desbloquear': () =>
        new Promise<Response>((r) => {
          liberar = () => r(respostaJson(200, USUARIOS.itens[0]));
        }),
    });
    await screen.findByText('Ana · Usuário · Bloqueado');
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Desbloquear' }));
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Tornar administrador' }) as HTMLButtonElement).disabled,
      ).toBe(true),
    );
    expect((screen.getByRole('button', { name: 'Desbloquear' }) as HTMLButtonElement).disabled).toBe(true);
    liberar();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Tornar administrador' })).toBeNull());
  });
});
