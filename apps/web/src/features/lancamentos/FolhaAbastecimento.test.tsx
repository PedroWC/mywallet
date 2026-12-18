import { describe, expect, test } from 'bun:test';
import type { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import {
  criarFetchFalso,
  type RotasFalsas,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

const PREFS = {
  toleranciaDias: 3,
  fuso: 'America/Campo_Grande',
  modoOrcamento: false,
  incluirTerceirosNoSaldo: true,
  usarLlm: false,
};

const CONTA = {
  id: 2,
  nome: 'Conta própria (Pix/débito)',
  tipo: 'DEBITO',
  diaFechamento: null,
  diaVencimento: null,
  emissor: null,
  ativo: true,
};
const C6 = {
  id: 3,
  nome: 'C6 crédito',
  tipo: 'CREDITO',
  diaFechamento: 10,
  diaVencimento: 17,
  emissor: 'C6',
  ativo: true,
};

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

function abrirApp(rotas: RotasFalsas = {}) {
  const f = criarFetchFalso({
    'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
    'GET /api/v1/lancamentos/padroes': () =>
      respostaJson(200, { meioPagamentoId: 2, responsavelId: 1, hoje: '2026-12-07' }),
    'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [CONTA, C6] }),
    'GET /api/v1/responsaveis': () =>
      respostaJson(200, {
        itens: [
          { id: 1, nome: 'Eu', titular: true, ativo: true },
          { id: 4, nome: 'Mãe', titular: false, ativo: true },
        ],
      }),
    'GET /api/v1/categorias': () =>
      respostaJson(200, {
        itens: [
          { id: 7, nome: 'Mercado', grupoOrcamento: 'NECESSIDADES', ativo: true, combustivel: false },
          { id: 8, nome: 'Gasolina', grupoOrcamento: 'NECESSIDADES', ativo: true, combustivel: true },
        ],
      }),
    'GET /api/v1/veiculos': () =>
      respostaJson(200, { itens: [{ id: 1, nome: 'Civic', combustivelPadrao: 'GASOLINA', ativo: true }] }),
    'GET /api/v1/veiculos/1/estatisticas': () =>
      respostaJson(200, {
        veiculo: { id: 1, nome: 'Civic' },
        periodo: { de: '2026-01-01', ate: '2026-12-07', agrupar: 'mes' },
        totais: {},
        serie: [],
        segmentos: [],
        abastecimentos: [
          {
            lancamentoId: 9,
            data: '2026-11-20',
            odometroKm: 45000,
            litrosMl: 33904,
            valor: 20000,
            combustivel: 'GASOLINA',
            tanqueCheio: true,
            kmDesdeAnterior: null,
            kmPorLitroCentesimos: null,
          },
        ],
      }),
    'POST /api/v1/lancamentos': () => respostaJson(201, LANCAMENTO),
    ...rotas,
  });
  const { queryClient } = renderizarComApp(undefined, {
    rota: '/mes',
    fetch: f.fetch,
    sessaoInicial: sessaoDto('USER'),
  });
  qcAtual = queryClient;
  return f;
}

let qcAtual: QueryClient | null = null;

/** Espera consultas e mutações em voo terminarem (sem atualizações fora de `act`). */
async function ocioso() {
  await waitFor(() => expect((qcAtual?.isFetching() ?? 0) + (qcAtual?.isMutating() ?? 0)).toBe(0));
}

async function abrirFolha() {
  const mais = (await screen.findAllByRole('button', { name: 'Novo lançamento' })).find((b) =>
    b.closest('nav'),
  ) as HTMLElement;
  // A folha é lazy: a montagem após o carregamento do módulo acontece dentro de `act`.
  await act(async () => {
    fireEvent.click(mais);
    await import('./FolhaLancamento');
    await new Promise((r) => setTimeout(r, 0));
  });
  const dialogo = await screen.findByRole('dialog', { name: 'Novo lançamento' });
  // Padrões carregados: o meio padrão aparece selecionado.
  await waitFor(() => expect((screen.getByLabelText('Meio') as HTMLSelectElement).value).toBe('2'));
  await ocioso();
  return dialogo;
}

function teclar(...teclas: string[]) {
  for (const t of teclas) fireEvent.click(screen.getByRole('button', { name: t }));
}

function valorCampo(rotulo: string): string {
  return (screen.getByLabelText(rotulo) as HTMLInputElement).value;
}

const posts = (f: { chamadas: Request[] }) =>
  f.chamadas.filter((c) => c.method === 'POST' && new URL(c.url).pathname === '/api/v1/lancamentos');

async function corpo(r: Request | undefined) {
  return JSON.parse(await (r as Request).clone().text());
}

async function preencherBasico() {
  teclar('2', '0', '0', '0', '0');
  fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'Posto Ipiranga' } });
}

describe('FolhaLancamento: abastecimento (funcionalidade 8, F2)', () => {
  test('CA-04: sem categoria de combustível o bloco não aparece', async () => {
    abrirApp();
    await abrirFolha();
    expect(screen.queryByText('Abastecimento')).toBeNull();
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: '7' } });
    expect(screen.queryByText('Abastecimento')).toBeNull();
    await ocioso();
  });

  test('CA-05: categoria de combustível mostra o bloco; km e preço entram no corpo em milésimos', async () => {
    const f = abrirApp();
    await abrirFolha();
    await preencherBasico();
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Veículo'), { target: { value: '1' } });
    // O preço vem do último abastecimento (R$ 200,00 ÷ 33,904 L = 5,899); o km só aparece como referência.
    await waitFor(() => expect(valorCampo('Preço do litro (R$)')).toBe('5,899'));
    expect(valorCampo('Quilometragem do painel')).toBe('');
    expect(screen.getByText('Último registro: 45.000 km em 20/11/2026.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Quilometragem do painel'), { target: { value: '45400' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(posts(f).length).toBe(1));
    expect((await corpo(posts(f)[0])).abastecimento).toEqual({
      veiculoId: 1,
      odometroKm: 45400,
      precoLitro: 5899,
      tanqueCheio: true,
    });
    await ocioso();
  });

  test('CA-05: com veículo escolhido, km e preço são obrigatórios e nada é enviado', async () => {
    const f = abrirApp();
    await abrirFolha();
    await preencherBasico();
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Veículo'), { target: { value: '1' } });
    await ocioso();
    fireEvent.change(screen.getByLabelText('Preço do litro (R$)'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Informe a quilometragem.')).toBeTruthy();
    expect(screen.getByText('Informe o preço do litro, como 5,899.')).toBeTruthy();
    expect(posts(f).length).toBe(0);
  });

  test('"Nenhum" grava o lançamento sem abastecimento', async () => {
    const f = abrirApp();
    await abrirFolha();
    await preencherBasico();
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(posts(f).length).toBe(1));
    expect((await corpo(posts(f)[0])).abastecimento).toBeUndefined();
    await ocioso();
  });

  test('CA-07: ODOMETRO_INCOERENTE aparece no campo de km, com o texto do servidor', async () => {
    abrirApp({
      'POST /api/v1/lancamentos': () =>
        respostaProblema(422, 'ODOMETRO_INCOERENTE', 'O km deve ficar acima de 45.000 km (20/11/2026).'),
    });
    await abrirFolha();
    await preencherBasico();
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Veículo'), { target: { value: '1' } });
    await ocioso();
    fireEvent.change(screen.getByLabelText('Quilometragem do painel'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('O km deve ficar acima de 45.000 km (20/11/2026).')).toBeTruthy();
    await ocioso();
  });
});
