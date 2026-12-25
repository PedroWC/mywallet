import { describe, expect, test } from 'bun:test';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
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
      limitesToken: {
        efetivo: { porMinuto: 20, porDia: 300 },
        ajuste: { porMinuto: null, porDia: null },
      },
    },
    {
      id: '3',
      nome: 'Léo',
      email: 'leo@x.com',
      papel: 'ADMIN',
      status: 'ATIVO',
      ultimoAcessoEm: null,
      limitesToken: {
        efetivo: { porMinuto: 100, porDia: 1000 },
        ajuste: { porMinuto: null, porDia: null },
      },
    },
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
    fireEvent.click(screen.getByRole('button', { name: 'Alterar papel' }));
    fireEvent.click(screen.getByRole('radio', { name: /^Administrador/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar papel' }));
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
    // 5xx mostra também o código da requisição (E-03).
    expect(await screen.findByText(/Algo deu errado\. Código: req-1/)).toBeTruthy();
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
    fireEvent.click(screen.getByRole('button', { name: 'Alterar papel' }));
    fireEvent.click(screen.getByRole('radio', { name: /^Administrador/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar papel' }));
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
      expect((screen.getByRole('button', { name: 'Alterar papel' }) as HTMLButtonElement).disabled).toBe(
        true,
      ),
    );
    expect((screen.getByRole('button', { name: 'Desbloquear' }) as HTMLButtonElement).disabled).toBe(true);
    liberar();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Alterar papel' })).toBeNull());
  });

  describe('excluir usuário (RF-USR-07, HU-05 #6)', () => {
    async function abrirExclusao(rotas: Parameters<typeof criarFetchFalso>[0] = {}) {
      const f = abrir(rotas);
      await screen.findByText('Léo · Administrador · Ativo');
      const menu = screen.getByRole('button', { name: 'Ações de Léo' });
      fireEvent.click(menu);
      fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
      return { f, menu };
    }

    test('Excluir abre o diálogo inline (sem window.confirm), com aviso, campo rotulado e foco nele', async () => {
      let confirmou = false;
      const original = window.confirm;
      window.confirm = () => {
        confirmou = true;
        return true;
      };
      try {
        const { f } = await abrirExclusao();
        const dialogo = screen.getByRole('dialog');
        expect(dialogo.getAttribute('aria-modal')).toBe('true');
        expect(screen.getByText('Isto remove Léo e todos os dados dele de forma definitiva.')).toBeTruthy();
        const campo = screen.getByLabelText('Digite o e-mail de Léo para confirmar');
        expect(document.activeElement).toBe(campo);
        expect(confirmou).toBe(false);
        expect(f.chamadas.some((c) => c.method === 'POST')).toBe(false);
      } finally {
        window.confirm = original;
      }
    });

    test('enviar chama POST …/excluir com o e-mail digitado; sucesso remove da lista e anuncia', async () => {
      let lista = USUARIOS.itens.map((u) => ({ ...u }));
      const f = abrir({
        'GET /api/v1/admin/usuarios': () => respostaJson(200, { itens: lista }),
        'POST /api/v1/admin/usuarios/3/excluir': () => {
          lista = lista.filter((u) => u.id !== '3');
          return new Response(null, { status: 204 });
        },
      });
      await screen.findByText('Léo · Administrador · Ativo');
      fireEvent.click(screen.getByRole('button', { name: 'Ações de Léo' }));
      fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
      fireEvent.change(screen.getByLabelText('Digite o e-mail de Léo para confirmar'), {
        target: { value: 'Leo@X.com ' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
      // O anúncio é o último passo (depois da lista atualizada): esperá-lo evita updates fora de act.
      expect(await screen.findByText('Usuário excluído.')).toBeTruthy();
      expect(screen.queryByText('Léo · Administrador · Ativo')).toBeNull();
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Usuários' })),
      );
      const post = f.chamadas.find((c) => c.method === 'POST' && c.url.endsWith('/usuarios/3/excluir'));
      expect(JSON.parse((await post?.text()) ?? '{}')).toEqual({ email: 'Leo@X.com' });
      expect(screen.getByText('Ana · Usuário · Bloqueado')).toBeTruthy();
    });

    test('CONFIRMACAO_INVALIDA aparece ligada ao campo por aria-describedby', async () => {
      await abrirExclusao({
        'POST /api/v1/admin/usuarios/3/excluir': () =>
          respostaProblema(400, 'CONFIRMACAO_INVALIDA', 'x', {
            erros: [{ campo: 'email', mensagem: 'O e-mail digitado não confere.' }],
          }),
      });
      const campo = screen.getByLabelText('Digite o e-mail de Léo para confirmar');
      fireEvent.change(campo, { target: { value: 'outro@x.com' } });
      fireEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
      const msg = await screen.findByText('O e-mail digitado não confere.');
      expect(campo.getAttribute('aria-invalid')).toBe('true');
      expect(campo.getAttribute('aria-describedby')).toBe(msg.id);
      expect(screen.getByText('Léo · Administrador · Ativo')).toBeTruthy();
    });

    test('ULTIMO_ADMIN mostra a mensagem-chave em alerta', async () => {
      await abrirExclusao({
        'POST /api/v1/admin/usuarios/3/excluir': () =>
          respostaProblema(422, 'ULTIMO_ADMIN', 'mensagem diferente do servidor'),
      });
      fireEvent.change(screen.getByLabelText('Digite o e-mail de Léo para confirmar'), {
        target: { value: 'leo@x.com' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
      expect((await screen.findByRole('alert')).textContent).toContain(
        'O sistema precisa de ao menos um administrador ativo.',
      );
    });

    test('qualquer 400 com erros[0].campo email aparece ligado ao campo', async () => {
      await abrirExclusao({
        'POST /api/v1/admin/usuarios/3/excluir': () =>
          respostaProblema(400, 'ENTRADA_INVALIDA', 'x', {
            erros: [{ campo: 'email', mensagem: 'E-mail inválido.' }],
          }),
      });
      const campo = screen.getByLabelText('Digite o e-mail de Léo para confirmar');
      fireEvent.change(campo, { target: { value: 'a@b.co' } });
      fireEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
      const msg = await screen.findByText('E-mail inválido.');
      expect(campo.getAttribute('aria-describedby')).toBe(msg.id);
    });

    test('Esc e Cancelar ficam desabilitados enquanto a exclusão está pendente', async () => {
      let liberar: () => void = () => {};
      await abrirExclusao({
        'POST /api/v1/admin/usuarios/3/excluir': () =>
          new Promise<Response>((r) => {
            liberar = () => r(new Response(null, { status: 204 }));
          }),
      });
      fireEvent.change(screen.getByLabelText('Digite o e-mail de Léo para confirmar'), {
        target: { value: 'leo@x.com' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
      await waitFor(() =>
        expect((screen.getByRole('button', { name: 'Cancelar' }) as HTMLButtonElement).disabled).toBe(true),
      );
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      expect(screen.getByRole('dialog')).toBeTruthy();
      liberar();
      await screen.findByText('Usuário excluído.');
    });

    test('o admin que exclui a si mesmo não refaz consultas, sem alerta, e vai para /entrar', async () => {
      let excluido = false;
      let gets = 0;
      const f = abrir({
        'GET /api/v1/admin/usuarios': () => {
          gets += 1;
          return excluido
            ? respostaProblema(401, 'SESSAO_INVALIDA', 'x')
            : respostaJson(200, {
                itens: [{ ...USUARIOS.itens[1], id: '1', nome: 'Ana', email: 'ana@exemplo.com' }],
              });
        },
        'POST /api/v1/admin/usuarios/1/excluir': () => {
          excluido = true;
          return new Response(null, { status: 204 });
        },
      });
      await screen.findByText('Ana · Administrador · Ativo');
      fireEvent.click(screen.getByRole('button', { name: 'Ações de Ana' }));
      fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
      fireEvent.change(screen.getByLabelText('Digite o e-mail de Ana para confirmar'), {
        target: { value: 'ana@exemplo.com' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
      expect(await screen.findByRole('heading', { level: 1, name: 'Entrar' })).toBeTruthy();
      expect(screen.getByText('Sua conta foi excluída.')).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(gets).toBe(1);
      expect(f.chamadas.filter((c) => c.url.includes('/auth/refresh'))).toHaveLength(0);
    });

    test('Cancelar e Esc fecham e devolvem o foco ao botão ⋯', async () => {
      const { menu } = await abrirExclusao();
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.activeElement).toBe(menu);

      fireEvent.click(menu);
      fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
      expect(screen.getByRole('dialog')).toBeTruthy();
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.activeElement).toBe(menu);
    });

    test('S-23: um diálogo de exclusão por vez; abrir o de Ana fecha o de Léo', async () => {
      await abrirExclusao();
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: 'Ações de Ana' }));
      fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
      const dialogos = screen.getAllByRole('dialog');
      expect(dialogos).toHaveLength(1);
      expect(dialogos[0]?.textContent).toContain('Isto remove Ana');
      const campo = screen.getByLabelText('Digite o e-mail de Ana para confirmar');
      expect(document.activeElement === campo).toBe(true);
      await act(async () => {});
    });

    test('Tab no último controle volta ao primeiro (foco preso)', async () => {
      await abrirExclusao();
      const campo = screen.getByLabelText('Digite o e-mail de Léo para confirmar');
      const cancelar = screen.getByRole('button', { name: 'Cancelar' });
      cancelar.focus();
      act(() => {
        fireEvent.keyDown(cancelar, { key: 'Tab' });
      });
      expect(document.activeElement).toBe(campo);
      fireEvent.keyDown(campo, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(cancelar);
    });
  });

  // RN-USR-13: limite do token de API por usuário.
  test('CA-L11: abre o diálogo com o limite de hoje e grava o ajuste (vazio = padrão do papel)', async () => {
    const f = abrir({
      'PUT /api/v1/admin/usuarios/2/limites-token': () =>
        respostaJson(200, {
          efetivo: { porMinuto: 40, porDia: 300 },
          ajuste: { porMinuto: 40, porDia: null },
        }),
    });
    await screen.findByText('Ana · Usuário · Bloqueado');
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Limites do token de API' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Limites do token de API de Ana' });
    expect(dialogo.textContent).toContain('Hoje: 20 por minuto e 300 por dia.');
    fireEvent.change(screen.getByLabelText('Por minuto'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar limites' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(true));
    const put = f.chamadas.find((c) => c.method === 'PUT');
    expect(put?.url.endsWith('/admin/usuarios/2/limites-token')).toBe(true);
    expect(JSON.parse((await put?.text()) ?? '{}')).toEqual({ porMinuto: 40, porDia: null });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('CA-L12: valor inválido mostra o erro no campo e não chama a API', async () => {
    const f = abrir({});
    await screen.findByText('Léo · Administrador · Ativo');
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Léo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Limites do token de API' }));
    fireEvent.change(await screen.findByLabelText('Por dia'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar limites' }));
    expect((await screen.findByRole('alert')).textContent).toContain('O limite mínimo é 1.');
    expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(false);
  });

  test('CA-L13: Esc fecha o diálogo sem salvar e o foco volta ao botão de ações', async () => {
    const f = abrir({});
    await screen.findByText('Ana · Usuário · Bloqueado');
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Limites do token de API' }));
    const dialogo = await screen.findByRole('dialog');
    fireEvent.keyDown(dialogo, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ações de Ana' }));
    expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(false);
  });

  test('CA-L14: erro da API aparece em alerta e o diálogo continua aberto', async () => {
    abrir({
      'PUT /api/v1/admin/usuarios/2/limites-token': () => respostaProblema(500, 'ERRO_INTERNO', 'x'),
    });
    await screen.findByText('Ana · Usuário · Bloqueado');
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Limites do token de API' }));
    fireEvent.change(await screen.findByLabelText('Por minuto'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar limites' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Algo deu errado');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
