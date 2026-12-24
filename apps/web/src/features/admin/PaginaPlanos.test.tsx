import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import {
  criarFetchFalso,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

const PLANOS = {
  itens: [
    {
      id: '1',
      codigo: 'FUNDADOR',
      nome: 'Fundador',
      ativo: true,
      padrao: true,
      limites: {},
      funcionalidades: {},
      precoMensalCentavos: null,
      atualizadoEm: '2026-12-01T00:00:00Z',
    },
    {
      id: '2',
      codigo: 'GRATUITO',
      nome: 'Gratuito',
      ativo: true,
      padrao: false,
      limites: { lancamentosPorMes: 100, etiquetas: 3 },
      funcionalidades: { importacaoPdf: false },
      precoMensalCentavos: null,
      atualizadoEm: '2026-12-01T00:00:00Z',
    },
  ],
};

const USUARIOS = {
  itens: [
    {
      id: '2',
      nome: 'Ana',
      email: 'ana@x.com',
      papel: 'USER',
      status: 'ATIVO',
      ultimoAcessoEm: null,
      assinatura: {
        plano: { id: '2', codigo: 'GRATUITO', nome: 'Gratuito' },
        status: 'ATIVA',
        limitesExtra: {},
        cortesiaAte: null,
        uso: { lancamentosPorMes: 12, etiquetas: 1 },
      },
    },
    { id: '3', nome: 'Léo', email: 'leo@x.com', papel: 'USER', status: 'ATIVO', ultimoAcessoEm: null },
  ],
};

function abrir(rota: string, rotas: Parameters<typeof criarFetchFalso>[0] = {}) {
  const f = criarFetchFalso({
    'GET /api/v1/admin/planos': () => respostaJson(200, PLANOS),
    'GET /api/v1/admin/usuarios': () => respostaJson(200, USUARIOS),
    ...rotas,
  });
  renderizarComApp(undefined, { rota, fetch: f.fetch, sessaoInicial: sessaoDto('ADMIN') });
  return f;
}

describe('T2-O4 CA-P19: telas do admin para planos (D2)', () => {
  test('T2-O4 CA-P19: o catálogo lista os planos com limites; "Sem limite" para o Fundador', async () => {
    abrir('/mais/admin/planos');
    expect(await screen.findByText(/Fundador · Plano padrão/)).toBeTruthy();
    expect(screen.getByText('Lançamentos no mês: 100 · Etiquetas: 3')).toBeTruthy();
    expect(screen.getByText('Sem limite')).toBeTruthy();
  });

  test('T2-O4 CA-P19: editar plano envia limites, só as chaves preenchidas, e o motivo', async () => {
    const f = abrir('/mais/admin/planos', {
      'PUT /api/v1/admin/planos/2': () => respostaJson(200, PLANOS.itens[1]),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Editar plano Gratuito' }));
    fireEvent.change(await screen.findByLabelText('Etiquetas'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Lançamentos no mês'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Motivo da alteração'), { target: { value: 'ajuste' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(true));
    const put = f.chamadas.find((c) => c.method === 'PUT') as Request;
    expect(await put.json()).toMatchObject({ limites: { etiquetas: 5 }, motivo: 'ajuste', padrao: false });
  });

  test('T2-O7 CA-X01: preço e recursos do plano: mostra, valida e envia em centavos', async () => {
    const f = abrir('/mais/admin/planos', {
      'PUT /api/v1/admin/planos/2': () => respostaJson(200, PLANOS.itens[1]),
    });
    expect(await screen.findByText('Não inclui: Importar fatura em PDF')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Editar plano Gratuito' }));
    const preco = await screen.findByLabelText(/Preço por mês/);
    fireEvent.change(preco, { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText(/Informe o preço/)).toBeTruthy();
    expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(false);
    fireEvent.change(preco, { target: { value: '19,90' } });
    fireEvent.click(screen.getByLabelText('Relatórios do ano'));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(true));
    const put = f.chamadas.find((c) => c.method === 'PUT') as Request;
    expect(await put.json()).toMatchObject({
      precoMensalCentavos: 1990,
      funcionalidades: { importacaoPdf: false, relatorioAnual: false },
    });
  });

  test('T2-O4 CA-P19: motivo vazio mostra o erro do servidor (MOTIVO_OBRIGATORIO)', async () => {
    abrir('/mais/admin/planos', {
      'PUT /api/v1/admin/planos/2': () => respostaProblema(422, 'MOTIVO_OBRIGATORIO', 'Informe o motivo.'),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Editar plano Gratuito' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Informe o motivo.')).toBeTruthy();
  });

  test('T2-O4 CA-P19: a lista de usuários mostra plano e contagens, e a busca filtra por plano', async () => {
    abrir('/mais/admin/usuarios');
    expect(await screen.findByText('Plano Gratuito · Ativa')).toBeTruthy();
    expect(screen.getByText(/Uso: Lançamentos no mês 12 · Etiquetas 1/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Buscar por nome, e-mail ou plano'), {
      target: { value: 'gratuito' },
    });
    expect(screen.queryByText(/Léo/)).toBeNull();
    expect(screen.getByText(/Ana/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Buscar por nome, e-mail ou plano'), { target: { value: 'zzz' } });
    expect(screen.getByText('Nenhum usuário encontrado.')).toBeTruthy();
  });

  test('T2-O4 CA-P19: alterar assinatura envia plano, situação, cota extra, cortesia e motivo', async () => {
    const f = abrir('/mais/admin/usuarios', {
      'PUT /api/v1/admin/usuarios/2/assinatura': () => new Response(null, { status: 204 }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Ações de Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Plano e cota' }));
    fireEvent.change(await screen.findByLabelText('Plano'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Situação'), { target: { value: 'TESTE' } });
    fireEvent.change(screen.getByLabelText('Etiquetas'), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText('Motivo da alteração'), { target: { value: 'piloto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(true));
    const put = f.chamadas.find((c) => c.method === 'PUT') as Request;
    expect(await put.json()).toEqual({
      planoId: 1,
      status: 'TESTE',
      limitesExtra: { etiquetas: 7 },
      cortesia: null,
      motivo: 'piloto',
    });
  });

  test('T2-O4 CA-P19: erro ao carregar o catálogo mostra "Tentar de novo"', async () => {
    abrir('/mais/admin/planos', {
      'GET /api/v1/admin/planos': () => respostaProblema(500, 'ERRO_INTERNO', 'x'),
    });
    expect(await screen.findByRole('button', { name: /Tentar de novo/ })).toBeTruthy();
  });
});
