import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, ocioso } from '../lancamentos/testes-lancamentos';

const plano = (extra: Record<string, unknown> = {}) => ({
  plano: { codigo: 'GRATUITO', nome: 'Gratuito' },
  status: 'ATIVA',
  origem: 'PADRAO',
  cortesiaAte: null,
  testeAte: null,
  pagoAte: null,
  emCarencia: false,
  renovacaoCancelada: false,
  renovaSozinho: false,
  renovacao: null,
  funcionalidades: {},
  limites: { lancamentosPorMes: 100, etiquetas: 3 },
  uso: { lancamentosPorMes: 42, etiquetas: 3, meiosPagamento: 2 },
  ...extra,
});

const SEM_VENDA = { vendaAtiva: false, diasTeste: null, planos: [], fornecedor: null };

async function abrir(resposta: () => Response) {
  const f = abrirApp('/mais/plano', {
    'GET /api/v1/planos': () => respostaJson(200, SEM_VENDA),
    'GET /api/v1/eu/cobrancas': () => respostaJson(200, { itens: [], proximo: null }),
    'GET /api/v1/eu/plano': resposta,
    'POST /api/v1/eu/plano/ampliacao': () => new Response(null, { status: 204 }),
  });
  await screen.findByRole('heading', { name: 'Meu plano' });
  await ocioso();
  return f;
}

describe('T2-O4 CA-P12: tela Meu plano (RN-PLA-05)', () => {
  test('T2-O4 CA-P12: mostra o plano, o status e o uso de cada limite; sem limite aparece "Sem limite"', async () => {
    await abrir(() => respostaJson(200, plano()));
    expect(await screen.findByText('Gratuito')).toBeTruthy();
    expect(screen.getByText('Ativa')).toBeTruthy();
    expect(screen.getByText('42 de 100')).toBeTruthy();
    expect(screen.getByText('3 de 3')).toBeTruthy();
    expect(screen.getByText('limite atingido', { exact: false })).toBeTruthy();
    expect(screen.getAllByText('Sem limite').length).toBeGreaterThan(0);
  });

  test('T2-O4 CA-P12: conta somente leitura mostra o aviso, com texto e não só cor', async () => {
    await abrir(() => respostaJson(200, plano({ status: 'SOMENTE_LEITURA' })));
    expect(await screen.findByText(/modo somente leitura/)).toBeTruthy();
  });

  test('T2-O4 CA-P12: erro da consulta mostra "Tentar de novo"', async () => {
    await abrir(() => respostaProblema(500, 'ERRO_INTERNO', 'Falhou.'));
    expect(await screen.findByRole('button', { name: /Tentar de novo/ })).toBeTruthy();
  });

  test('T2-O4 CA-P12: o item Meu plano está em Mais → Conta', async () => {
    abrirApp('/mais', {});
    expect(await screen.findByRole('link', { name: 'Meu plano' })).toBeTruthy();
  });

  test('T2-O4 CA-P20: aviso ao chegar a 80% e outro, mais forte, ao atingir o limite (B4)', async () => {
    await abrir(() =>
      respostaJson(
        200,
        plano({
          limites: { lancamentosPorMes: 100, etiquetas: 3, veiculos: 10 },
          uso: { lancamentosPorMes: 85, etiquetas: 3, veiculos: 1 },
        }),
      ),
    );
    expect(await screen.findByText(/Você atingiu o limite de: Etiquetas/)).toBeTruthy();
    expect(screen.getByText(/80% ou mais de: Lançamentos no mês/)).toBeTruthy();
  });

  test('T2-O4 CA-P20: abaixo de 80% não há aviso', async () => {
    await abrir(() => respostaJson(200, plano({ limites: { etiquetas: 10 }, uso: { etiquetas: 2 } })));
    await screen.findByText('Gratuito');
    expect(screen.queryByText(/80% ou mais/)).toBeNull();
    expect(screen.queryByText(/atingiu o limite/)).toBeNull();
  });

  test('T2-O4 CA-P20: com limite atingido, "Pedir ampliação" envia o pedido do recurso e confirma', async () => {
    const f = await abrir(() =>
      respostaJson(200, plano({ limites: { etiquetas: 3 }, uso: { etiquetas: 3 } })),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Pedir ampliação' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'POST')).toBe(true));
    const post = f.chamadas.find((c) => c.method === 'POST') as Request;
    expect(post.url.endsWith('/eu/plano/ampliacao')).toBe(true);
    expect(await post.json()).toEqual({ recurso: 'etiquetas' });
  });
});
