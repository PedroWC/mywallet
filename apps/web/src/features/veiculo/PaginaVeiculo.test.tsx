import { describe, expect, test } from 'bun:test';
import type { EstatisticasVeiculoDto } from '@extrato/shared';
import { screen } from '@testing-library/react';
import { respostaJson } from '../../../test/utilitarios';
import { abrirApp, ocioso } from '../lancamentos/testes-lancamentos';
import { inicioDoPeriodo } from './formatar';

const VEICULOS = {
  'GET /api/v1/veiculos': () =>
    respostaJson(200, { itens: [{ id: 1, nome: 'Civic', combustivelPadrao: 'GASOLINA', ativo: true }] }),
};

const totais = (extra: Partial<EstatisticasVeiculoDto['totais']> = {}): EstatisticasVeiculoDto['totais'] => ({
  abastecimentos: 2,
  gasto: 40000,
  litrosMl: 80000,
  kmRodados: 400,
  consumo: { km: 400, litrosMl: 40000, kmPorLitroCentesimos: 1000, segmentos: 2 },
  precoMedioLitroMilesimos: 5000,
  custoPorKmMilesimos: 500,
  ...extra,
});

const estatisticas = (extra: Partial<EstatisticasVeiculoDto> = {}): EstatisticasVeiculoDto => ({
  veiculo: { id: 1, nome: 'Civic' },
  periodo: { de: '2026-01-01', ate: '2026-12-07', agrupar: 'mes' },
  totais: totais(),
  serie: [{ periodo: '2026-11', ...totais() }],
  segmentos: [],
  abastecimentos: [
    {
      lancamentoId: 10,
      data: '2026-11-01',
      odometroKm: 10400,
      litrosMl: 40000,
      valor: 20000,
      combustivel: 'GASOLINA',
      tanqueCheio: true,
      kmDesdeAnterior: 400,
      kmPorLitroCentesimos: 1000,
    },
  ],
  ...extra,
});

describe('PaginaVeiculo (funcionalidade 8, F3)', () => {
  test('CA-12: mostra consumo médio, indicadores e a lista de abastecimentos', async () => {
    abrirApp('/mais/veiculo', {
      ...VEICULOS,
      'GET /api/v1/veiculos/1/estatisticas': () => respostaJson(200, estatisticas()),
    });
    const heroi = await screen.findByRole('region', { name: 'Consumo médio' });
    expect(heroi.textContent).toContain('10,00 km/l');
    expect(screen.getByText('em 2 trechos')).toBeTruthy();
    expect(screen.getByText('400 km')).toBeTruthy();
    expect(screen.getByText('R$ 400,00')).toBeTruthy();
    expect(screen.getByText('R$ 5,000')).toBeTruthy();
    expect(screen.getByText(/Tanque cheio · 400 km desde o anterior/)).toBeTruthy();
    await ocioso();
  });

  test('CA-17: sem trecho fechado aparece "Dados insuficientes", nunca zero', async () => {
    abrirApp('/mais/veiculo', {
      ...VEICULOS,
      'GET /api/v1/veiculos/1/estatisticas': () =>
        respostaJson(
          200,
          estatisticas({
            totais: totais({ consumo: null, precoMedioLitroMilesimos: null, custoPorKmMilesimos: null }),
          }),
        ),
    });
    expect(await screen.findByText('Dados insuficientes')).toBeTruthy();
    await ocioso();
  });

  test('CA-18: período sem abastecimento mostra o estado vazio', async () => {
    abrirApp('/mais/veiculo', {
      ...VEICULOS,
      'GET /api/v1/veiculos/1/estatisticas': () =>
        respostaJson(200, estatisticas({ abastecimentos: [], serie: [] })),
    });
    expect(await screen.findByText('Nenhum abastecimento neste período.')).toBeTruthy();
    await ocioso();
  });

  test('sem veículo cadastrado oferece o cadastro', async () => {
    abrirApp('/mais/veiculo', { 'GET /api/v1/veiculos': () => respostaJson(200, { itens: [] }) });
    expect(await screen.findByText('Cadastre um veículo para acompanhar o consumo.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Cadastrar veículo' })).toBeTruthy();
    await ocioso();
  });

  test('o período inclui o mês corrente', () => {
    expect(inicioDoPeriodo('2026-12-07', 12)).toBe('2026-01-01');
    expect(inicioDoPeriodo('2026-02-10', 3)).toBe('2025-12-01');
  });
});
