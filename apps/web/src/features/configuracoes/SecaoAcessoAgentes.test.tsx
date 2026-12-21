import { afterEach, describe, expect, test } from 'bun:test';
import type { TokenApiDto } from '@extrato/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  criarFetchFalso,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';
import { ocioso } from '../lancamentos/testes-lancamentos';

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
const TOKEN_CLARO = `ext_${'a'.repeat(43)}`;
const ativo: TokenApiDto = {
  id: 1,
  nome: 'Terminal',
  prefixo: 'ext_aaaaaaaa',
  escopos: ['lancamentos:criar', 'cadastros:ler'],
  status: 'ATIVO',
  expiraEm: '2027-01-16T12:00:00.000Z',
  ultimoUsoEm: null,
  revogadoEm: null,
  criadoEm: '2026-12-17T12:00:00.000Z',
};
const revogado: TokenApiDto = {
  ...ativo,
  id: 2,
  nome: 'Antigo',
  status: 'REVOGADO',
  revogadoEm: '2026-12-18T12:00:00.000Z',
};
const expirado: TokenApiDto = { ...ativo, id: 3, nome: 'Vencido', status: 'EXPIRADO' };

const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
afterEach(() => {
  if (original) Object.defineProperty(navigator, 'clipboard', original);
});

async function abrir(rotas: Parameters<typeof criarFetchFalso>[0]) {
  const f = criarFetchFalso({
    'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
    'GET /api/v1/auth/sessoes': () => respostaJson(200, { itens: [] }),
    ...rotas,
  });
  renderizarComApp(undefined, {
    rota: '/mais/configuracoes/agentes',
    fetch: f.fetch,
    sessaoInicial: sessaoDto('USER'),
  });
  await screen.findByRole('heading', { name: 'Acesso para agentes', level: 2 });
  return f;
}

function secao() {
  return screen.getByRole('region', { name: 'Acesso para agentes' });
}

describe('SecaoAcessoAgentes (CA-18)', () => {
  test('CA-18: lista vazia mostra a mensagem e o formulário de criação', async () => {
    await abrir({ 'GET /api/v1/tokens-api': () => respostaJson(200, { itens: [] }) });
    expect(await screen.findByText('Nenhum token de acesso ainda.')).toBeTruthy();
    expect(within(secao()).getByLabelText('Nome do token')).toBeTruthy();
    expect(within(secao()).getByLabelText('Validade')).toBeTruthy();
    expect(within(secao()).getByRole('checkbox', { name: 'Criar lançamentos' })).toBeTruthy();
    await ocioso();
  });

  test('CA-18: lista com status em texto; só o ativo pode ser revogado', async () => {
    await abrir({
      'GET /api/v1/tokens-api': () => respostaJson(200, { itens: [ativo, revogado, expirado] }),
    });
    const linhas = (await within(secao()).findAllByRole('listitem')).filter((i) =>
      i.textContent?.includes('ext_'),
    );
    expect(linhas).toHaveLength(3);
    expect(linhas[0]?.textContent).toContain('Ativo');
    expect(linhas[0]?.textContent).toContain('Nunca usado');
    expect(linhas[1]?.textContent).toContain('Revogado');
    expect(linhas[2]?.textContent).toContain('Expirado');
    expect(within(linhas[0] as HTMLElement).getByRole('button', { name: 'Revogar' })).toBeTruthy();
    expect(within(linhas[1] as HTMLElement).queryByRole('button', { name: 'Revogar' })).toBeNull();
    expect(within(linhas[2] as HTMLElement).queryByRole('button', { name: 'Revogar' })).toBeNull();
    await ocioso();
  });

  test('CA-18: cria o token, mostra o claro uma única vez, copia e some ao concluir', async () => {
    const copiados: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (t: string) => void copiados.push(t) },
    });
    let itens: TokenApiDto[] = [];
    const f = await abrir({
      'GET /api/v1/tokens-api': () => respostaJson(200, { itens }),
      'POST /api/v1/tokens-api': () => {
        itens = [ativo];
        return respostaJson(201, { ...ativo, token: TOKEN_CLARO });
      },
    });
    await screen.findByText('Nenhum token de acesso ainda.');
    fireEvent.change(within(secao()).getByLabelText('Nome do token'), { target: { value: 'Terminal' } });
    fireEvent.click(within(secao()).getByRole('button', { name: 'Criar token' }));

    const campo = (await within(secao()).findByLabelText('Seu token (aparece só agora)')) as HTMLInputElement;
    expect(campo.value).toBe(TOKEN_CLARO);
    expect(campo.readOnly).toBe(true);
    expect(within(secao()).getByText(/não será mostrado de novo/i)).toBeTruthy();
    const post = f.chamadas.find((c) => c.method === 'POST');
    expect(JSON.parse((await post?.text()) ?? '{}')).toEqual({
      nome: 'Terminal',
      validadeDias: 30,
      escopos: ['lancamentos:criar', 'cadastros:ler'],
    });

    fireEvent.click(within(secao()).getByRole('button', { name: 'Copiar token' }));
    expect(await screen.findByText('Token copiado.')).toBeTruthy();
    expect(copiados).toEqual([TOKEN_CLARO]);

    fireEvent.click(within(secao()).getByRole('button', { name: 'Já guardei, concluir' }));
    await waitFor(() => expect(screen.queryByLabelText('Seu token (aparece só agora)')).toBeNull());
    expect(document.body.textContent).not.toContain(TOKEN_CLARO);
    expect(await within(secao()).findByText('Terminal')).toBeTruthy();
    await ocioso();
  });

  test('CA-18: nome vazio e nenhuma permissão mostram erro no campo, sem chamar a API', async () => {
    const f = await abrir({ 'GET /api/v1/tokens-api': () => respostaJson(200, { itens: [] }) });
    await screen.findByText('Nenhum token de acesso ainda.');
    fireEvent.click(within(secao()).getByRole('checkbox', { name: 'Criar lançamentos' }));
    fireEvent.click(within(secao()).getByRole('checkbox', { name: 'Ler meios, responsáveis e categorias' }));
    fireEvent.click(within(secao()).getByRole('button', { name: 'Criar token' }));
    const nome = within(secao()).getByLabelText('Nome do token');
    await waitFor(() => expect(nome.getAttribute('aria-invalid')).toBe('true'));
    expect(within(secao()).getByText('Escolha ao menos uma permissão.')).toBeTruthy();
    expect(f.chamadas.some((c) => c.method === 'POST')).toBe(false);
    await ocioso();
  });

  test('CA-18: falha ao criar mostra o erro e não exibe token', async () => {
    await abrir({
      'GET /api/v1/tokens-api': () => respostaJson(200, { itens: [] }),
      'POST /api/v1/tokens-api': () => respostaProblema(500, 'ERRO_INTERNO', 'Erro.'),
    });
    await screen.findByText('Nenhum token de acesso ainda.');
    fireEvent.change(within(secao()).getByLabelText('Nome do token'), { target: { value: 'Terminal' } });
    fireEvent.click(within(secao()).getByRole('button', { name: 'Criar token' }));
    expect(await within(secao()).findByRole('alert')).toBeTruthy();
    expect(screen.queryByLabelText('Seu token (aparece só agora)')).toBeNull();
    await ocioso();
  });

  test('CA-18: revogar pede confirmação, chama a API, anuncia e atualiza o status', async () => {
    let itens = [ativo];
    const f = await abrir({
      'GET /api/v1/tokens-api': () => respostaJson(200, { itens }),
      'DELETE /api/v1/tokens-api/1': () => {
        itens = [{ ...ativo, status: 'REVOGADO', revogadoEm: '2026-12-18T12:00:00.000Z' }];
        return new Response(null, { status: 204 });
      },
    });
    fireEvent.click(await within(secao()).findByRole('button', { name: 'Revogar' }));
    expect(f.chamadas.some((c) => c.method === 'DELETE')).toBe(false);
    expect(document.activeElement === within(secao()).getByRole('button', { name: 'Sim, revogar' })).toBe(
      true,
    );
    fireEvent.click(within(secao()).getByRole('button', { name: 'Sim, revogar' }));
    expect(await screen.findByText('Token revogado.')).toBeTruthy();
    await waitFor(() => expect(within(secao()).queryByRole('button', { name: 'Revogar' })).toBeNull());
    expect(within(secao()).getByText('Revogado')).toBeTruthy();
    await ocioso();
  });

  test('CA-18: cancelar a revogação não chama a API', async () => {
    const f = await abrir({ 'GET /api/v1/tokens-api': () => respostaJson(200, { itens: [ativo] }) });
    fireEvent.click(await within(secao()).findByRole('button', { name: 'Revogar' }));
    fireEvent.click(within(secao()).getByRole('button', { name: 'Cancelar' }));
    expect(within(secao()).getByRole('button', { name: 'Revogar' })).toBeTruthy();
    expect(f.chamadas.some((c) => c.method === 'DELETE')).toBe(false);
    await ocioso();
  });

  test('CA-18: erro ao carregar a lista oferece tentar de novo', async () => {
    let falhou = true;
    await abrir({
      'GET /api/v1/tokens-api': () => {
        if (falhou) return respostaProblema(500, 'ERRO_INTERNO', 'Erro.');
        return respostaJson(200, { itens: [ativo] });
      },
    });
    const tentar = await within(secao()).findByRole('button', { name: 'Tentar de novo' });
    falhou = false;
    fireEvent.click(tentar);
    expect(await within(secao()).findByText('Terminal')).toBeTruthy();
    await ocioso();
  });
});
