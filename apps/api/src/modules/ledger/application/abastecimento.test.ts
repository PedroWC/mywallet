import { describe, expect, test } from 'bun:test';
import type { RepositorioAbastecimentos } from '../domain/repositorios';
import { prepararAbastecimento } from './abastecimento';

// Funcionalidade 8, F2 (RN-VEI-03, CA-08): parcela e fixo não têm abastecimento.
const repoQueNaoDeveSerChamado = new Proxy({} as RepositorioAbastecimentos, {
  get: () => () => {
    throw new Error('não deveria consultar o banco');
  },
});

const lanc = {
  tipo: 'DESPESA',
  data: '2026-12-05',
  valor: 20000,
  parcelamentoId: null,
  recorrenciaId: null,
} as const;
const entrada = { veiculoId: 1, odometroKm: 1000, precoLitro: 5899, tanqueCheio: true };

describe('prepararAbastecimento: lançamentos que não aceitam abastecimento (RN-VEI-03)', () => {
  test('parcela de compra parcelada', async () => {
    const r = await prepararAbastecimento(
      repoQueNaoDeveSerChamado,
      { ...lanc, parcelamentoId: 9 },
      1,
      entrada,
      null,
    );
    expect(!r.ok && r.erro.code).toBe('ABASTECIMENTO_NAO_APLICAVEL');
  });
  test('lançamento fixo', async () => {
    const r = await prepararAbastecimento(
      repoQueNaoDeveSerChamado,
      { ...lanc, recorrenciaId: 3 },
      1,
      entrada,
      null,
    );
    expect(!r.ok && r.erro.code).toBe('ABASTECIMENTO_NAO_APLICAVEL');
  });
  test('receita', async () => {
    const r = await prepararAbastecimento(
      repoQueNaoDeveSerChamado,
      { ...lanc, tipo: 'RECEITA' },
      1,
      entrada,
      null,
    );
    expect(!r.ok && r.erro.code).toBe('ABASTECIMENTO_NAO_APLICAVEL');
  });
});

describe('prepararAbastecimento: teto dos litros derivados (RN-VEI-02)', () => {
  test('valor e preço que dariam mais litros que a coluna comporta viram 422 ENTRADA_INVALIDA, não 500', async () => {
    const repo = {
      travarVeiculo: async () => ({ id: 1, ativo: true, combustivelPadrao: 'GASOLINA' }),
      vizinhos: async () => ({ anterior: null, proximo: null }),
    } as unknown as RepositorioAbastecimentos;
    const r = await prepararAbastecimento(
      repo,
      { ...lanc, valor: 10_000_000 },
      null,
      { ...entrada, precoLitro: 100 },
      null,
    );
    expect(!r.ok && r.erro.code).toBe('ENTRADA_INVALIDA');
  });
});
