import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import {
  criarFetchFalso,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';
import { Rotas } from '../../app/rotas';
import { criarArmazemMemoria } from '../../lib/fila-offline/armazem-memoria';
import type { ArmazemFila } from '../../lib/fila-offline/tipos';
import { ProvedorFilaOffline } from '../lancamentos/ProvedorFilaOffline';
import { itemDeTeste } from '../lancamentos/testes-lancamentos';

const PREFS = {
  toleranciaDias: 3,
  fuso: 'America/Campo_Grande',
  modoOrcamento: false,
  incluirTerceirosNoSaldo: true,
  usarLlm: false,
  convencaoCompetencia: 'FIM_CICLO',
};
const ROTAS = {
  'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
  'GET /api/v1/tokens-api': () => respostaJson(200, { itens: [] }),
  'GET /api/v1/auth/sessoes': () => respostaJson(200, { itens: [] }),
  'POST /api/v1/auth/logout': () => respostaJson(204),
  'POST /api/v1/lancamentos': () => respostaProblema(503, 'INDISPONIVEL', 'x'),
};

async function preparar(
  itens: number,
  extra: Parameters<typeof criarFetchFalso>[0] = {},
  rota = '/mais/configuracoes',
) {
  const armazem = criarArmazemMemoria();
  for (let n = 1; n <= itens; n++) await armazem.adicionar(itemDeTeste(n));
  await armazem.gravarCadastro('1', 'padroes', { x: 1 });
  await armazem.gravarCadastro('2', 'padroes', { x: 2 });
  await armazem.adicionar({ ...itemDeTeste(99), usuarioId: '2' });
  const f = criarFetchFalso({ ...ROTAS, ...extra });
  const r = renderizarComApp(
    <ProvedorFilaOffline armazem={armazem}>
      <Rotas />
    </ProvedorFilaOffline>,
    { rota, fetch: f.fetch, sessaoInicial: sessaoDto('USER') },
  );
  await screen.findByRole('heading', { level: 1 });
  return { armazem, f, ...r };
}

const restos = async (a: ArmazemFila, u: string) => ({
  itens: (await a.listar(u)).length,
  cadastro: await a.lerCadastro(u, 'padroes'),
});

describe('Saída e fila offline (HU-30, RF-LAN-13)', () => {
  test('T2-O5 CA-K04 / CA-11: sair com itens pendentes pede confirmação de perigo antes de apagar fila e cadastros', async () => {
    const { armazem, f } = await preparar(2);
    await screen.findByText('2 lançamentos aguardando envio');
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    expect(await screen.findByText(/serão perdidos/)).toBeTruthy();
    const confirmar = screen.getByRole('button', { name: 'Sair e perder os lançamentos' });
    expect(confirmar.className).toContain('bg-perigo');
    expect(await restos(armazem, '1')).toEqual({ itens: 2, cadastro: { x: 1 } });
    expect(f.chamadas.some((c) => c.url.endsWith('/auth/logout'))).toBe(false);
    fireEvent.click(confirmar);
    await waitFor(async () => expect(await restos(armazem, '1')).toEqual({ itens: 0, cadastro: null }));
    expect(f.chamadas.some((c) => c.url.endsWith('/auth/logout'))).toBe(true);
    // o outro usuário do aparelho não é tocado (CA-10)
    expect(await restos(armazem, '2')).toEqual({ itens: 1, cadastro: { x: 2 } });
  });

  test('cancelar a confirmação mantém sessão e fila', async () => {
    const { armazem, sessao } = await preparar(1);
    await screen.findByText('1 lançamento aguardando envio');
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(sessao.obter().status).toBe('autenticado');
    expect((await armazem.listar('1')).length).toBe(1);
    expect(screen.queryByText(/serão perdidos/)).toBeNull();
  });

  test('sair sem itens pendentes não pede confirmação e ainda apaga os cadastros locais', async () => {
    const { armazem } = await preparar(0);
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    await waitFor(async () => expect(await restos(armazem, '1')).toEqual({ itens: 0, cadastro: null }));
    expect(screen.queryByText(/serão perdidos/)).toBeNull();
    expect(await restos(armazem, '2')).toEqual({ itens: 1, cadastro: { x: 2 } });
  });

  test('excluir a conta apaga fila e cadastros locais', async () => {
    const { armazem } = await preparar(
      1,
      { 'POST /api/v1/auth/conta/excluir': () => respostaJson(204) },
      '/mais/configuracoes/meus-dados',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Excluir minha conta' }));
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'segredo123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
    await waitFor(async () => expect(await restos(armazem, '1')).toEqual({ itens: 0, cadastro: null }));
    expect(await restos(armazem, '2')).toEqual({ itens: 1, cadastro: { x: 2 } });
  });

  test('CA-06: sessão expirada (limpar) não apaga fila nem cadastros', async () => {
    const { armazem, sessao } = await preparar(2);
    sessao.limpar();
    await new Promise((r) => setTimeout(r, 30));
    expect(await restos(armazem, '1')).toEqual({ itens: 2, cadastro: { x: 1 } });
  });

  test('CA-10: entrar com outro usuário não apaga a fila do anterior', async () => {
    const { armazem, sessao } = await preparar(2);
    sessao.definir({ ...sessaoDto('USER'), usuario: { ...sessaoDto('USER').usuario, id: '2' } });
    await new Promise((r) => setTimeout(r, 30));
    expect(await restos(armazem, '1')).toEqual({ itens: 2, cadastro: { x: 1 } });
  });
});
