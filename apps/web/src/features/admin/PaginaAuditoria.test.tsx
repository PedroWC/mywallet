import { describe, expect, test } from 'bun:test';
import { fireEvent, screen } from '@testing-library/react';
import { criarFetchFalso, renderizarComApp, respostaJson, sessaoDto } from '../../../test/utilitarios';

const EVENTO = (id: string, acao: string) => ({
  id,
  criadoEm: '2026-12-07T12:12:00Z',
  acao,
  ator: { id: '1', nome: 'Ana' },
  alvo: { id: '3', nome: 'Léo' },
  ip: '203.0.113.7',
  detalhe: null,
});

function abrir(corpo: unknown) {
  const f = criarFetchFalso({ 'GET /api/v1/admin/auditoria': () => respostaJson(200, corpo) });
  renderizarComApp(undefined, {
    rota: '/mais/admin/auditoria',
    fetch: f.fetch,
    sessaoInicial: sessaoDto('ADMIN'),
  });
  return f;
}

describe('PaginaAuditoria (S-25)', () => {
  test('mostra eventos na ordem recebida, com rótulo, ator, alvo e IP', async () => {
    abrir({
      itens: [EVENTO('2', 'USUARIO_BLOQUEADO'), EVENTO('1', 'ACAO_NOVA_X')],
      pagina: 1,
      tamanho: 20,
      total: 2,
    });
    const rotulos = await screen.findAllByText(/Usuário bloqueado|ACAO_NOVA_X/);
    expect(rotulos.map((r) => r.textContent)).toEqual(['Usuário bloqueado', 'ACAO_NOVA_X']);
    expect(screen.getAllByText('203.0.113.7')).toHaveLength(2);
    expect(screen.getAllByText('Ana')).toHaveLength(2);
    expect(screen.getAllByText('Léo')).toHaveLength(2);
    expect((screen.getByRole('button', { name: 'Próxima página' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Página anterior' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  test('RF-USR-07: ator/alvo com nome vazio (usuário excluído) aparecem como "Usuário excluído"; null não mostra nada', async () => {
    abrir({
      itens: [
        { ...EVENTO('2', 'USUARIO_BLOQUEADO'), alvo: { id: '9', nome: '' } },
        { ...EVENTO('1', 'CONVITE_CRIADO'), ator: { id: '8', nome: '' }, alvo: null },
        { ...EVENTO('3', 'AUTH_LOGIN_FALHA'), ator: null, alvo: { id: '3', nome: 'Léo' } },
      ],
      pagina: 1,
      tamanho: 20,
      total: 3,
    });
    await screen.findAllByText('Usuário excluído');
    expect(screen.getAllByText('Usuário excluído')).toHaveLength(2);
    expect(screen.getAllByText('Ana')).toHaveLength(1);
  });

  test('USUARIO_EXCLUIDO com alvo sem nome não repete o texto: só o rótulo da ação', async () => {
    abrir({
      itens: [{ ...EVENTO('2', 'USUARIO_EXCLUIDO'), alvo: { id: '9', nome: '' } }],
      pagina: 1,
      tamanho: 20,
      total: 1,
    });
    expect(await screen.findAllByText('Usuário excluído')).toHaveLength(1);
  });

  test('total 25 habilita Próxima página e busca a página 2', async () => {
    const f = abrir({ itens: [EVENTO('1', 'USUARIO_BLOQUEADO')], pagina: 1, tamanho: 20, total: 25 });
    await screen.findByText('Usuário bloqueado');
    const proxima = screen.getByRole('button', { name: 'Próxima página' }) as HTMLButtonElement;
    expect(proxima.disabled).toBe(false);
    fireEvent.click(proxima);
    await screen.findByText('Página 2 de 2');
    expect(f.chamadas.some((c) => c.url.endsWith('/admin/auditoria?pagina=2&tamanho=20'))).toBe(true);
  });

  test('vazio', async () => {
    abrir({ itens: [], pagina: 1, tamanho: 20, total: 0 });
    expect(await screen.findByText('Nenhum evento registrado.')).toBeTruthy();
  });
});
