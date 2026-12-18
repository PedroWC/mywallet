import { afterEach, describe, expect, test } from 'bun:test';
import type { LancamentoDto } from '@extrato/shared';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import {
  criarFetchFalso,
  type RotasFalsas,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';
import { Rotas } from '../../app/rotas';
import { criarArmazemMemoria } from '../../lib/fila-offline/armazem-memoria';
import type { ArmazemFila, ItemFila } from '../../lib/fila-offline/tipos';
import { FormLancamento } from './FormLancamento';
import { ProvedorFilaOffline } from './ProvedorFilaOffline';

const CONTA = {
  id: 2,
  nome: 'Conta',
  tipo: 'DEBITO',
  diaFechamento: null,
  diaVencimento: null,
  emissor: null,
  ativo: true,
};
const EU = { id: 1, nome: 'Eu', titular: true, ativo: true };
const PADROES = { meioPagamentoId: 2, responsavelId: 1, hoje: '2026-12-07' };
const LANCAMENTO = {
  id: 10,
  tipo: 'DESPESA',
  data: '2026-12-07',
  competencia: '2026-12',
  competenciaManual: false,
  estabelecimento: 'Comper',
  observacao: null,
  valor: 4590,
  meioPagamento: { id: 2, nome: CONTA.nome },
  responsavel: { id: 1, nome: 'Eu', titular: true },
  categoria: null,
  pagoComReserva: false,
  aConfirmar: false,
  conferido: false,
  emFaturaFechada: false,
  criadoEm: '2026-12-07T12:00:00Z',
};

function definirOnline(valor: boolean) {
  Object.defineProperty(navigator, 'onLine', { value: valor, configurable: true });
}
afterEach(() => definirOnline(true));

const REDE_CAIU = () => {
  throw new TypeError('rede');
};

const ROTAS_ONLINE: RotasFalsas = {
  'GET /api/v1/preferencias': () =>
    respostaJson(200, {
      toleranciaDias: 3,
      incluirTerceirosNoSaldo: false,
      modo503020: false,
      metaReservaPct: null,
    }),
  'GET /api/v1/lancamentos/padroes': () => respostaJson(200, PADROES),
  'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [CONTA] }),
  'GET /api/v1/responsaveis': () => respostaJson(200, { itens: [EU] }),
  'GET /api/v1/categorias': () => respostaJson(200, { itens: [] }),
};

/** Aparelho que já abriu o app com internet: tem a cópia local dos cadastros. */
async function armazemComCopia(): Promise<ArmazemFila> {
  const a = criarArmazemMemoria();
  await a.gravarCadastro('1', 'padroes', PADROES);
  await a.gravarCadastro('1', 'meios', { itens: [CONTA] });
  await a.gravarCadastro('1', 'responsaveis', { itens: [EU] });
  await a.gravarCadastro('1', 'categorias', { itens: [] });
  return a;
}

function item(n: number): ItemFila {
  return {
    id: `i${n}`,
    usuarioId: '1',
    chave: `c${n}`,
    corpo: {
      tipo: 'DESPESA',
      valor: 100,
      estabelecimento: `L${n}`,
      data: '2026-12-07',
      meioPagamentoId: 2,
      responsavelId: 1,
      categoriaId: null,
      observacao: null,
      pagoComReserva: false,
      confirmarDuplicidade: false,
    },
    criadoEm: `2026-12-07T10:${String(n).padStart(2, '0')}:00Z`,
    estado: 'PENDENTE',
    motivo: null,
    tentativas: 0,
    proximaTentativaEm: null,
  };
}

async function abrirApp(rotas: RotasFalsas, armazem: ArmazemFila) {
  const f = criarFetchFalso(rotas);
  renderizarComApp(
    <ProvedorFilaOffline armazem={armazem}>
      <Rotas />
    </ProvedorFilaOffline>,
    { rota: '/mes', fetch: f.fetch, sessaoInicial: sessaoDto('USER') },
  );
  const mais = (await screen.findAllByRole('button', { name: 'Novo lançamento' })).find((b) =>
    b.closest('nav'),
  ) as HTMLElement;
  await act(async () => {
    fireEvent.click(mais);
    await import('./FolhaLancamento');
    await new Promise((r) => setTimeout(r, 0));
  });
  await screen.findByRole('dialog', { name: 'Novo lançamento' });
  return f;
}

async function preencherESalvar() {
  await waitFor(() => expect((screen.getByLabelText('Meio') as HTMLSelectElement).value).toBe('2'));
  for (const t of ['4', '5']) fireEvent.click(screen.getByRole('button', { name: t }));
  fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'Comper' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
}

const posts = (f: { chamadas: Request[] }) =>
  f.chamadas.filter((c) => c.method === 'POST' && new URL(c.url).pathname === '/api/v1/lancamentos');

describe('FolhaLancamento sem rede (RF-LAN-13, HU-28)', () => {
  test('CA-01: offline, salvar guarda no aparelho e mostra "Guardado no aparelho"', async () => {
    definirOnline(false);
    const armazem = await armazemComCopia();
    const rotasOffline: RotasFalsas = {};
    for (const k of Object.keys(ROTAS_ONLINE)) rotasOffline[k] = REDE_CAIU;
    const f = await abrirApp(rotasOffline, armazem);
    await screen.findByText(/Sem conexão\. Este lançamento será guardado/);
    await preencherESalvar();
    expect(await screen.findByText('Guardado no aparelho. Será enviado quando a rede voltar.')).toBeTruthy();
    const [guardado] = await armazem.listar('1');
    expect(guardado?.corpo).toMatchObject({ estabelecimento: 'Comper', valor: 4500, meioPagamentoId: 2 });
    expect(posts(f)).toHaveLength(0);
  });

  test('CA-03: POST com erro de rede enfileira com a mesma chave do POST', async () => {
    const armazem = await armazemComCopia();
    const f = await abrirApp({ ...ROTAS_ONLINE, 'POST /api/v1/lancamentos': REDE_CAIU }, armazem);
    await preencherESalvar();
    expect(await screen.findByText('Guardado no aparelho. Será enviado quando a rede voltar.')).toBeTruthy();
    const [guardado] = await armazem.listar('1');
    expect(posts(f)[0]?.headers.get('Idempotency-Key')).toBe(guardado?.chave ?? 'x');
  });

  test('erro 422 do servidor continua sendo exibido e não enfileira', async () => {
    const armazem = await armazemComCopia();
    await abrirApp(
      {
        ...ROTAS_ONLINE,
        'POST /api/v1/lancamentos': () => respostaProblema(422, 'VALIDACAO', 'Meio inativo.'),
      },
      armazem,
    );
    await preencherESalvar();
    expect(await screen.findByText('Meio inativo.')).toBeTruthy();
    expect(await armazem.listar('1')).toEqual([]);
  });

  test('CA-12: com 50 itens, lançar offline mostra a fila cheia e não grava', async () => {
    definirOnline(false);
    const armazem = await armazemComCopia();
    for (let n = 0; n < 50; n++) await armazem.adicionar(item(n));
    const rotasOffline: RotasFalsas = {};
    for (const k of Object.keys(ROTAS_ONLINE)) rotasOffline[k] = REDE_CAIU;
    await abrirApp(rotasOffline, armazem);
    await preencherESalvar();
    expect(await screen.findByText(/fila do aparelho está cheia/)).toBeTruthy();
    expect(await armazem.listar('1')).toHaveLength(50);
  });

  test('CA-13: armazém indisponível não oferece lançar offline e explica o motivo', async () => {
    definirOnline(false);
    const armazem = criarArmazemMemoria({ disponivel: false });
    const rotasOffline: RotasFalsas = {};
    for (const k of Object.keys(ROTAS_ONLINE)) rotasOffline[k] = REDE_CAIU;
    await abrirApp(rotasOffline, armazem);
    expect(await screen.findByText(/não consegue guardar lançamentos sem rede/)).toBeTruthy();
    expect(screen.queryByText(/será guardado no aparelho/)).toBeNull();
  });

  test('CA-15: sem cadastros locais a folha não oferece lançar offline e explica o motivo', async () => {
    definirOnline(false);
    const armazem = criarArmazemMemoria();
    const rotasOffline: RotasFalsas = {};
    for (const k of Object.keys(ROTAS_ONLINE)) rotasOffline[k] = REDE_CAIU;
    await abrirApp(rotasOffline, armazem);
    expect(await screen.findByText(/abra o app uma vez com internet neste aparelho/)).toBeTruthy();
    expect(screen.queryByText(/será guardado no aparelho/)).toBeNull();
  });

  test('CA-16: editar sem rede mostra "Sem conexão. Esta ação precisa de internet."', async () => {
    definirOnline(false);
    const f = criarFetchFalso({
      ...ROTAS_ONLINE,
      'PUT /api/v1/lancamentos/10': REDE_CAIU,
    });
    renderizarComApp(
      <FormLancamento modo="edicao" inicial={LANCAMENTO as unknown as LancamentoDto} onSalvo={() => {}} />,
      { fetch: f.fetch, sessaoInicial: sessaoDto('USER') },
    );
    await waitFor(() => expect((screen.getByLabelText('Meio') as HTMLSelectElement).value).toBe('2'));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Sem conexão. Esta ação precisa de internet.')).toBeTruthy();
  });
});
