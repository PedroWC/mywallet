import { describe, expect, test } from 'bun:test';
import { screen } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, ocioso } from '../lancamentos/testes-lancamentos';

const plano = (extra: Record<string, unknown> = {}) => ({
  plano: { codigo: 'GRATUITO', nome: 'Gratuito' },
  status: 'ATIVA',
  cortesiaAte: null,
  limites: { lancamentosPorMes: 100, etiquetas: 3 },
  uso: { lancamentosPorMes: 42, etiquetas: 3, meiosPagamento: 2 },
  ...extra,
});

async function abrir(resposta: () => Response) {
  const f = abrirApp('/mais/plano', { 'GET /api/v1/eu/plano': resposta });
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
});
