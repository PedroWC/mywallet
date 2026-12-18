import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { screen, waitFor } from '@testing-library/react';
import { act } from 'react';
import {
  criarFetchFalso,
  type RotasFalsas,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';
import { criarArmazemMemoria } from '../../lib/fila-offline/armazem-memoria';
import type { ArmazemFila, ItemFila } from '../../lib/fila-offline/tipos';
import type { CorpoLancamento } from './api';
import { ProvedorFilaOffline, useFilaOffline } from './ProvedorFilaOffline';

const corpo: CorpoLancamento = {
  tipo: 'DESPESA',
  valor: 1250,
  estabelecimento: 'Padaria',
  data: '2026-12-17',
  meioPagamentoId: 1,
  responsavelId: 1,
  categoriaId: null,
  observacao: null,
  pagoComReserva: false,
  confirmarDuplicidade: false,
};

const item = (id: string, usuarioId: string, criadoEm = '2026-12-17T10:00:00Z'): ItemFila => ({
  id,
  usuarioId,
  chave: `chave-${id}`,
  corpo,
  criadoEm,
  estado: 'PENDENTE',
  motivo: null,
  tentativas: 0,
  proximaTentativaEm: null,
});

function Sonda() {
  const f = useFilaOffline();
  return (
    <p data-testid="sonda">
      pendentes={f.pendentes} atencao={f.precisamAtencao} disponivel={String(f.disponivel)}
    </p>
  );
}

const POST = 'POST /api/v1/lancamentos';
const criado = () => respostaJson(201, { id: 1 });

function definirOnline(valor: boolean) {
  Object.defineProperty(navigator, 'onLine', { value: valor, configurable: true });
}

const locksOriginal = Object.getOwnPropertyDescriptor(navigator, 'locks');

beforeEach(() => definirOnline(true));
afterEach(() => {
  definirOnline(true);
  if (locksOriginal) Object.defineProperty(navigator, 'locks', locksOriginal);
  else Reflect.deleteProperty(navigator, 'locks');
});

describe('ProvedorFilaOffline (RF-LAN-13, HU-28)', () => {
  test('CA-02: o evento online envia a fila e invalida as consultas financeiras', async () => {
    definirOnline(false);
    const armazem = criarArmazemMemoria();
    await armazem.adicionar(item('1', '1'));
    const f = criarFetchFalso({ [POST]: criado });
    const { queryClient } = renderizarComApp(
      <ProvedorFilaOffline armazem={armazem}>
        <Sonda />
      </ProvedorFilaOffline>,
      { fetch: f.fetch, sessaoInicial: sessaoDto('USER') },
    );
    const invalidar = spyOn(queryClient, 'invalidateQueries');
    await waitFor(() => expect(screen.getByTestId('sonda').textContent).toContain('disponivel=true'));
    expect(f.chamadas.length).toBe(0);
    definirOnline(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(async () => expect(await armazem.listar('1')).toEqual([]));
    expect(f.chamadas.filter((c) => c.method === 'POST').length).toBe(1);
    expect(f.chamadas[0]?.headers.get('Idempotency-Key')).toBe('chave-1');
    expect(invalidar).toHaveBeenCalled();
  });

  test('CA-06: com 401 SESSAO_INVALIDA a fila fica intacta; após novo login do mesmo usuário é enviada', async () => {
    const armazem = criarArmazemMemoria();
    await armazem.adicionar(item('1', '1'));
    let sessaoValida = false;
    const rotas: RotasFalsas = {
      [POST]: () => (sessaoValida ? criado() : respostaProblema(401, 'SESSAO_INVALIDA', 'Sessão expirada.')),
      'POST /api/v1/auth/refresh': () => respostaProblema(401, 'SESSAO_INVALIDA', 'Sessão expirada.'),
    };
    const f = criarFetchFalso(rotas);
    const { sessao } = renderizarComApp(
      <ProvedorFilaOffline armazem={armazem}>
        <Sonda />
      </ProvedorFilaOffline>,
      { fetch: f.fetch, sessaoInicial: sessaoDto('USER') },
    );
    await waitFor(() => expect(sessao.obter().status).toBe('anonimo'));
    expect((await armazem.listar('1')).length).toBe(1);
    sessaoValida = true;
    act(() => sessao.definir(sessaoDto('USER', 't2')));
    await waitFor(async () => expect(await armazem.listar('1')).toEqual([]));
  });

  test('CA-10: usuário B autenticado não vê nem envia itens do usuário A', async () => {
    const armazem = criarArmazemMemoria();
    await armazem.adicionar(item('1', '1'));
    const f = criarFetchFalso({ [POST]: criado });
    renderizarComApp(
      <ProvedorFilaOffline armazem={armazem}>
        <Sonda />
      </ProvedorFilaOffline>,
      {
        fetch: f.fetch,
        sessaoInicial: { ...sessaoDto('USER'), usuario: { ...sessaoDto('USER').usuario, id: '2' } },
      },
    );
    await waitFor(() => expect(screen.getByTestId('sonda').textContent).toContain('disponivel=true'));
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.getByTestId('sonda').textContent).toContain('pendentes=0');
    expect(f.chamadas.length).toBe(0);
    expect((await armazem.listar('1')).length).toBe(1);
  });

  test('CA-14: duas rodadas simultâneas enviam cada item uma única vez', async () => {
    // Trava mínima no lugar de navigator.locks: uma rodada por vez, como entre abas.
    let fim: Promise<unknown> = Promise.resolve();
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request: (_nome: string, fn: () => Promise<unknown>) => {
          const r = fim.then(fn);
          fim = r.catch(() => {});
          return r;
        },
      },
    });
    const armazem = criarArmazemMemoria();
    await armazem.adicionar(item('1', '1'));
    const f = criarFetchFalso({
      [POST]: async () => {
        await new Promise((r) => setTimeout(r, 20));
        return criado();
      },
    });
    renderizarComApp(
      <>
        <ProvedorFilaOffline armazem={armazem}>
          <Sonda />
        </ProvedorFilaOffline>
        <ProvedorFilaOffline armazem={armazem}>
          <Sonda />
        </ProvedorFilaOffline>
      </>,
      { fetch: f.fetch, sessaoInicial: sessaoDto('USER') },
    );
    await waitFor(async () => expect(await armazem.listar('1')).toEqual([]));
    await new Promise((r) => setTimeout(r, 80));
    expect(f.chamadas.filter((c) => c.method === 'POST').length).toBe(1);
  });

  test('CA-09: erro 503 agenda nova tentativa e não perde o item', async () => {
    const armazem = criarArmazemMemoria();
    await armazem.adicionar(item('1', '1'));
    const f = criarFetchFalso({ [POST]: () => respostaProblema(503, 'INDISPONIVEL', 'Fora do ar.') });
    renderizarComApp(
      <ProvedorFilaOffline armazem={armazem}>
        <Sonda />
      </ProvedorFilaOffline>,
      { fetch: f.fetch, sessaoInicial: sessaoDto('USER') },
    );
    await waitFor(async () => expect((await armazem.listar('1'))[0]?.tentativas).toBe(1));
    const [i] = await armazem.listar('1');
    expect(i?.estado).toBe('PENDENTE');
    expect(i?.proximaTentativaEm).not.toBeNull();
    expect(screen.getByTestId('sonda').textContent).toContain('pendentes=1');
  });

  test('sem sessão autenticada o provedor não toca no armazém', async () => {
    const base = criarArmazemMemoria();
    const chamadas: string[] = [];
    const armazem = new Proxy(base, {
      get(alvo, prop, receptor) {
        const v = Reflect.get(alvo, prop, receptor);
        if (typeof v !== 'function') return v;
        return (...a: unknown[]) => {
          chamadas.push(String(prop));
          return (v as (...x: unknown[]) => unknown).apply(alvo, a);
        };
      },
    }) as ArmazemFila;
    const f = criarFetchFalso({ [POST]: criado });
    renderizarComApp(
      <ProvedorFilaOffline armazem={armazem}>
        <Sonda />
      </ProvedorFilaOffline>,
      { fetch: f.fetch, sessaoInicial: null },
    );
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(chamadas).toEqual([]);
    expect(screen.getByTestId('sonda').textContent).toContain('disponivel=false');
  });
});
