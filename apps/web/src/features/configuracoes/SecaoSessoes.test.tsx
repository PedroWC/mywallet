import { describe, expect, test } from 'bun:test';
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
const UA_LONGO = `Mozilla/5.0 ${'X'.repeat(80)}`;
const atual = {
  id: 's1',
  criadaEm: '2026-12-10T12:00:00.000Z',
  ultimoUsoEm: '2026-12-15T12:00:00.000Z',
  userAgent: 'Firefox/130',
  atual: true,
};
const outra = {
  id: 's2',
  criadaEm: '2026-12-01T12:00:00.000Z',
  ultimoUsoEm: '2026-12-12T12:00:00.000Z',
  userAgent: UA_LONGO,
  atual: false,
};

async function abrir(rotas: Parameters<typeof criarFetchFalso>[0]) {
  const f = criarFetchFalso({
    'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
    'GET /api/v1/tokens-api': () => respostaJson(200, { itens: [] }),
    ...rotas,
  });
  renderizarComApp(undefined, {
    rota: '/mais/configuracoes',
    fetch: f.fetch,
    sessaoInicial: sessaoDto('USER'),
  });
  await screen.findByLabelText('Tolerância de dias na conferência');
  return f;
}

describe('SecaoSessoes (RF-AUT-08)', () => {
  test('lista as sessões, marca a atual em texto e resume o user agent', async () => {
    await abrir({ 'GET /api/v1/auth/sessoes': () => respostaJson(200, { itens: [atual, outra] }) });
    const itens = await screen.findAllByRole('listitem');
    const lista = itens.filter((i) => i.textContent?.includes('Criada em'));
    expect(lista).toHaveLength(2);
    expect(within(lista[0] as HTMLElement).getByText(/Esta sessão/)).toBeTruthy();
    expect(within(lista[0] as HTMLElement).queryByRole('button', { name: 'Encerrar' })).toBeNull();
    expect(lista[0]?.textContent).toContain('15/12/2026');
    const segunda = lista[1] as HTMLElement;
    expect(segunda.textContent).toContain('…');
    expect(segunda.textContent).not.toContain(UA_LONGO);
    expect(within(segunda).getByRole('button', { name: 'Encerrar' })).toBeTruthy();
    await ocioso();
  });

  test('encerrar pede confirmação, remove da lista, anuncia e mantém o foco no título', async () => {
    let vivas = [atual, outra];
    const f = await abrir({
      'GET /api/v1/auth/sessoes': () => respostaJson(200, { itens: vivas }),
      'DELETE /api/v1/auth/sessoes/s2': () => {
        vivas = [atual];
        return new Response(null, { status: 204 });
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Encerrar' }));
    expect(f.chamadas.some((c) => c.method === 'DELETE')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Sim, encerrar' }));
    expect(await screen.findByText('Sessão encerrada.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Encerrar' })).toBeNull());
    expect(screen.queryByRole('button', { name: 'Encerrar as outras sessões' })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement === screen.getByRole('heading', { name: 'Sessões ativas' })).toBe(true),
    );
    await ocioso();
  });

  test('cancelar a confirmação não encerra nada', async () => {
    const f = await abrir({ 'GET /api/v1/auth/sessoes': () => respostaJson(200, { itens: [atual, outra] }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Encerrar' }));
    expect(document.activeElement === screen.getByRole('button', { name: 'Sim, encerrar' })).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    const botao = screen.getByRole('button', { name: 'Encerrar' });
    await waitFor(() => expect(document.activeElement === botao).toBe(true));
    expect(f.chamadas.some((c) => c.method === 'DELETE')).toBe(false);
    await ocioso();
  });

  test('404 ao encerrar (já encerrada em outro aparelho) mostra o erro, tira o item e devolve o foco', async () => {
    let vivas = [atual, outra];
    await abrir({
      'GET /api/v1/auth/sessoes': () => respostaJson(200, { itens: vivas }),
      'DELETE /api/v1/auth/sessoes/s2': () => {
        vivas = [atual];
        return respostaProblema(404, 'RECURSO_NAO_ENCONTRADO', 'Não encontrado.');
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Encerrar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sim, encerrar' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Encerrar' })).toBeNull());
    await waitFor(() =>
      expect(document.activeElement === screen.getByRole('heading', { name: 'Sessões ativas' })).toBe(true),
    );
    await ocioso();
  });

  test('erro de rede no encerramento devolve o foco ao Encerrar do item', async () => {
    await abrir({
      'GET /api/v1/auth/sessoes': () => respostaJson(200, { itens: [atual, outra] }),
      'DELETE /api/v1/auth/sessoes/s2': () => {
        throw new TypeError('rede');
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Encerrar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sim, encerrar' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    const botao = await screen.findByRole('button', { name: 'Encerrar' });
    await waitFor(() => expect(document.activeElement === botao).toBe(true));
    await ocioso();
  });

  test('encerrar as outras sessões chama a API e anuncia', async () => {
    let vivas = [atual, outra];
    await abrir({
      'GET /api/v1/auth/sessoes': () => respostaJson(200, { itens: vivas }),
      'POST /api/v1/auth/sessoes/encerrar-outras': () => {
        vivas = [atual];
        return respostaJson(200, { encerradas: 1 });
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Encerrar as outras sessões' }));
    expect(await screen.findByText('Outras sessões encerradas.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Encerrar' })).toBeNull());
    await ocioso();
  });

  test('erro na consulta mostra alerta e Tentar de novo recarrega', async () => {
    let n = 0;
    await abrir({
      'GET /api/v1/auth/sessoes': () => {
        if (n++ === 0) throw new TypeError('rede');
        return respostaJson(200, { itens: [atual] });
      },
    });
    expect((await screen.findByRole('alert')).textContent).toContain('Algo deu errado.');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText(/Esta sessão/)).toBeTruthy();
    await ocioso();
  });

  test('carregando mostra o estado de espera', async () => {
    await abrir({ 'GET /api/v1/auth/sessoes': () => new Promise<Response>(() => {}) });
    expect(screen.getAllByText('Carregando…').length).toBeGreaterThan(0);
  });
});
