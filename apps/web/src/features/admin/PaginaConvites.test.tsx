import { afterEach, describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import {
  criarFetchFalso,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

const CONVITE = {
  id: '9',
  email: 'nova@exemplo.com',
  papel: 'USER',
  status: 'PENDENTE',
  expiraEm: '2026-12-14T12:00:00Z',
  criadoEm: '2026-12-07T12:00:00Z',
};
const LINK = 'https://app/convite/tok123';

function abrir(rotas: Parameters<typeof criarFetchFalso>[0], itens: unknown[] = []) {
  const f = criarFetchFalso({ 'GET /api/v1/admin/convites': () => respostaJson(200, { itens }), ...rotas });
  renderizarComApp(undefined, {
    rota: '/mais/admin/convites',
    fetch: f.fetch,
    sessaoInicial: sessaoDto('ADMIN'),
  });
  return f;
}

function criar(email = 'nova@exemplo.com') {
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: email } });
  fireEvent.click(screen.getByRole('button', { name: 'Criar convite' }));
}

const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
afterEach(() => {
  if (original) Object.defineProperty(navigator, 'clipboard', original);
});

describe('PaginaConvites (S-24)', () => {
  test('cria convite, mostra link, copia e avisa e-mail enviado', async () => {
    const copiados: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (t: string) => void copiados.push(t) },
    });
    const f = abrir({
      'POST /api/v1/admin/convites': () =>
        respostaJson(201, { convite: CONVITE, link: LINK, emailEnviado: true }),
    });
    await screen.findByText('Nenhum convite ainda.');
    criar();
    expect(await screen.findByText(LINK)).toBeTruthy();
    expect(screen.getByText('E-mail enviado ao convidado.')).toBeTruthy();
    const post = f.chamadas.find((c) => c.method === 'POST');
    expect(JSON.parse((await post?.text()) ?? '{}')).toEqual({
      email: 'nova@exemplo.com',
      papel: 'USER',
      validadeDias: 7,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }));
    expect(await screen.findByText('Link copiado.')).toBeTruthy();
    expect(copiados).toEqual([LINK]);
  });

  test('emailEnviado false orienta a copiar o link', async () => {
    abrir({
      'POST /api/v1/admin/convites': () =>
        respostaJson(201, { convite: CONVITE, link: LINK, emailEnviado: false }),
    });
    await screen.findByText('Nenhum convite ainda.');
    criar();
    expect(await screen.findByText('Sem envio de e-mail: copie o link e envie ao convidado.')).toBeTruthy();
  });

  test('409 EMAIL_JA_CADASTRADO aparece no campo', async () => {
    abrir({
      'POST /api/v1/admin/convites': () => respostaProblema(409, 'EMAIL_JA_CADASTRADO', 'x'),
    });
    await screen.findByText('Nenhum convite ainda.');
    criar();
    expect(await screen.findByText('Já existe uma conta com este e-mail.')).toBeTruthy();
  });

  test('validade fora de 1..30 não chama a API', async () => {
    const f = abrir({});
    await screen.findByText('Nenhum convite ainda.');
    fireEvent.change(screen.getByLabelText('Validade (dias)'), { target: { value: '31' } });
    criar();
    await waitFor(() =>
      expect(screen.getByLabelText('Validade (dias)').getAttribute('aria-invalid')).toBe('true'),
    );
    expect(f.chamadas.some((c) => c.method === 'POST')).toBe(false);
  });

  test('EXPIRADO mostra Reemitir e não Revogar; PENDENTE revoga com confirmação', async () => {
    const f = abrir(
      {
        'POST /api/v1/admin/convites/9/revogar': () => respostaJson(200, { ...CONVITE, status: 'REVOGADO' }),
      },
      [{ ...CONVITE, id: '8', email: 'velho@x.com', status: 'EXPIRADO' }, CONVITE],
    );
    expect(await screen.findByText('Usuário · Expirado')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Reemitir' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Revogar' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Revogar' }));
    expect(screen.getByText('Revogar o convite para nova@exemplo.com?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.url.endsWith('/convites/9/revogar'))).toBe(true));
  });

  test('lista mostra Expira em dd/MM/yyyy HH:mm', async () => {
    abrir({}, [CONVITE]);
    expect(await screen.findByText('Expira em 14/12/2026 08:00')).toBeTruthy();
  });

  function listaMutavel(rotas: Parameters<typeof criarFetchFalso>[0], inicial: unknown[]) {
    let itens = inicial;
    let gets = 0;
    const f = criarFetchFalso({
      'GET /api/v1/admin/convites': () => {
        gets += 1;
        return respostaJson(200, { itens });
      },
      ...rotas,
    });
    renderizarComApp(undefined, {
      rota: '/mais/admin/convites',
      fetch: f.fetch,
      sessaoInicial: sessaoDto('ADMIN'),
    });
    return {
      gets: () => gets,
      definir: (novos: unknown[]) => {
        itens = novos;
      },
    };
  }

  test('criar refaz o GET e a lista mostra o novo convite', async () => {
    const m = listaMutavel(
      {
        'POST /api/v1/admin/convites': () => {
          m.definir([CONVITE]);
          return respostaJson(201, { convite: CONVITE, link: LINK, emailEnviado: true });
        },
      },
      [],
    );
    await screen.findByText('Nenhum convite ainda.');
    criar();
    expect(await screen.findByText('Usuário · Pendente')).toBeTruthy();
    expect(m.gets()).toBe(2);
  });

  test('revogar refaz o GET e mostra Revogado', async () => {
    const m = listaMutavel(
      {
        'POST /api/v1/admin/convites/9/revogar': () => {
          m.definir([{ ...CONVITE, status: 'REVOGADO' }]);
          return respostaJson(200, { ...CONVITE, status: 'REVOGADO' });
        },
      },
      [CONVITE],
    );
    await screen.findByText('Usuário · Pendente');
    fireEvent.click(screen.getByRole('button', { name: 'Revogar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Usuário · Revogado')).toBeTruthy();
    expect(m.gets()).toBe(2);
  });

  test('reemitir refaz o GET, mostra o novo link e o status atualizado', async () => {
    const m = listaMutavel(
      {
        'POST /api/v1/admin/convites/9/reemitir': () => {
          m.definir([CONVITE]);
          return respostaJson(201, { convite: CONVITE, link: LINK, emailEnviado: false });
        },
      },
      [{ ...CONVITE, status: 'EXPIRADO' }],
    );
    await screen.findByText('Usuário · Expirado');
    fireEvent.click(screen.getByRole('button', { name: 'Reemitir' }));
    expect(await screen.findByText('Usuário · Pendente')).toBeTruthy();
    expect(screen.getByText(LINK)).toBeTruthy();
    expect(m.gets()).toBe(2);
  });

  test('Link copiado não persiste para o convite seguinte', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => {} },
    });
    let n = 0;
    abrir({
      'POST /api/v1/admin/convites': () => {
        n += 1;
        return respostaJson(201, { convite: CONVITE, link: `${LINK}-${n}`, emailEnviado: true });
      },
    });
    await screen.findByText('Nenhum convite ainda.');
    criar();
    await screen.findByText(`${LINK}-1`);
    fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }));
    await screen.findByText('Link copiado.');
    criar('outra@exemplo.com');
    await screen.findByText(`${LINK}-2`);
    expect(screen.queryByText('Link copiado.')).toBeNull();
  });

  test('falha ao copiar mostra instrução e mantém o link visível', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error('negado');
        },
      },
    });
    abrir({
      'POST /api/v1/admin/convites': () =>
        respostaJson(201, { convite: CONVITE, link: LINK, emailEnviado: true }),
    });
    await screen.findByText('Nenhum convite ainda.');
    criar();
    await screen.findByText(LINK);
    fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }));
    expect(
      await screen.findByText('Não foi possível copiar. Selecione o link e copie manualmente.'),
    ).toBeTruthy();
    expect(screen.getByText(LINK)).toBeTruthy();
  });
});
