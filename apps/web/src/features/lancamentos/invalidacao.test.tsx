import { describe, expect, test } from 'bun:test';
import type { QueryClient } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { criarFetchFalso, renderizarComApp, respostaJson, sessaoDto } from '../../../test/utilitarios';
import { useDefinirTeto } from '../cadastros/api';
import { useSalvarPreferencias } from '../configuracoes/api';
import {
  useExcluirFatura,
  useFecharFatura,
  useImportarFatura,
  useMoverCompetencia,
  useReprocessar,
  useResolverItem,
} from '../faturas/api';
import { useCriarRecorrencia, useGerarFixos } from '../fixos/api';
import { useImportarPlanilha } from '../importacao/api';
import { useCancelarParcelamento, useCriarParcelamento } from '../parcelas/api';
import { useDefinirMeta } from '../reserva/api';
import { useCriarLancamento } from './api';
import { lancamento } from './testes-lancamentos';

const FINANCEIRO = [
  ['lancamentos'],
  ['resumo-mes', '2026-12'],
  ['parcelamentos'],
  ['fatura', 77],
  ['faturas'],
  ['a-receber'],
  ['reserva'],
  ['relatorio-anual', 2026],
] as const;

interface Mutacao {
  mutate: (v: never) => void;
}

function Gatilho({ usar, vars }: { usar: () => Mutacao; vars: unknown }) {
  const m = usar();
  return (
    <button type="button" onClick={() => m.mutate(vars as never)}>
      disparar
    </button>
  );
}

async function disparar(
  usar: () => Mutacao,
  vars: unknown,
  rota: string,
  resposta: unknown,
  chaves: readonly (readonly unknown[])[],
): Promise<QueryClient> {
  const f = criarFetchFalso({ [rota]: () => respostaJson(200, resposta) });
  const { queryClient } = renderizarComApp(<Gatilho usar={usar} vars={vars} />, {
    fetch: f.fetch,
    sessaoInicial: sessaoDto('USER'),
  });
  for (const k of chaves) queryClient.setQueryData([...k], {});
  fireEvent.click(screen.getByRole('button', { name: 'disparar' }));
  await waitFor(() => expect(f.chamadas.length).toBe(1));
  await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  return queryClient;
}

function esperarInvalidadas(qc: QueryClient, chaves: readonly (readonly unknown[])[]) {
  const velhas = chaves
    .filter((k) => qc.getQueryState([...k])?.isInvalidated !== true)
    .map((k) => k.join('/'));
  expect(velhas).toEqual([]);
}

const conferencia = { fatura: { id: 9 } };
const arquivo = new File(['x'], 'f.pdf');

const casos: [string, () => Mutacao, unknown, string, unknown][] = [
  [
    'lançamento criado',
    useCriarLancamento,
    { corpo: {}, chave: 'k' },
    'POST /api/v1/lancamentos',
    lancamento(),
  ],
  ['fixo criado', useCriarRecorrencia, {}, 'POST /api/v1/recorrencias', {}],
  ['fixos gerados', useGerarFixos, '2026-12', 'POST /api/v1/recorrencias/geracao', {}],
  ['parcelamento criado', useCriarParcelamento, { corpo: {}, chave: 'k' }, 'POST /api/v1/parcelamentos', {}],
  ['parcelamento cancelado', useCancelarParcelamento, 3, 'POST /api/v1/parcelamentos/3/cancelar', {}],
  [
    'planilha importada',
    useImportarPlanilha,
    { arquivo, mapeamento: {} },
    'POST /api/v1/importacoes/planilha',
    {},
  ],
  [
    'fatura importada',
    useImportarFatura,
    { arquivo, meioPagamentoId: 1, competencia: '2026-12', substituir: false },
    'POST /api/v1/faturas/importar',
    conferencia,
  ],
  [
    'item resolvido',
    () => useResolverItem(9),
    { itemId: 2, corpo: {} },
    'PATCH /api/v1/faturas/9/itens/2',
    conferencia,
  ],
  [
    'fatura reprocessada',
    () => useReprocessar(9),
    undefined,
    'POST /api/v1/faturas/9/reprocessar',
    conferencia,
  ],
  ['fatura fechada', () => useFecharFatura(9), undefined, 'POST /api/v1/faturas/9/fechar', conferencia],
  ['fatura excluída', () => useExcluirFatura(9), undefined, 'DELETE /api/v1/faturas/9', {}],
  [
    'competência movida',
    useMoverCompetencia,
    { lancamentoId: 1, competencia: '2027-01' },
    'PUT /api/v1/lancamentos/1/competencia',
    lancamento(),
  ],
];

describe('invalidarFinanceiro (I-1)', () => {
  for (const [nome, usar, vars, rota, resposta] of casos) {
    test(`HU-24/HU-25: ${nome} invalida lançamentos, resumo, parcelas, faturas, a receber, reserva e anual`, async () => {
      const qc = await disparar(usar, vars, rota, resposta, FINANCEIRO);
      esperarInvalidadas(qc, FINANCEIRO);
    });
  }

  test('HU-20: a conferência que a resposta acabou de gravar não é invalidada (sem novo GET)', async () => {
    const qc = await disparar(
      () => useReprocessar(9),
      undefined,
      'POST /api/v1/faturas/9/reprocessar',
      conferencia,
      [...FINANCEIRO, ['fatura', 9]],
    );
    expect(qc.getQueryState(['fatura', 9])?.isInvalidated).toBe(false);
  });

  test('HU-24 #3: definir meta invalida reserva, resumo e relatório anual', async () => {
    const chaves = [['reserva'], ['resumo-mes', '2026-12'], ['relatorio-anual', 2026]] as const;
    const qc = await disparar(
      useDefinirMeta,
      { tipo: 'VALOR', valor: 100 },
      'PUT /api/v1/reserva/meta',
      {},
      chaves,
    );
    esperarInvalidadas(qc, chaves);
  });

  test('RN-TET-03: definir teto invalida os tetos e o resumo do mês', async () => {
    const chaves = [['tetos'], ['resumo-mes', '2026-12']] as const;
    const qc = await disparar(
      useDefinirTeto,
      { categoriaId: 5, valor: 100 },
      'PUT /api/v1/tetos/5',
      {},
      chaves,
    );
    esperarInvalidadas(qc, chaves);
  });

  test('RN-ARE-04, RF-CFG-01: salvar preferências invalida resumo, anual, a receber e reserva', async () => {
    const chaves = [
      ['lancamentos'],
      ['resumo-mes', '2026-12'],
      ['relatorio-anual', 2026],
      ['a-receber'],
      ['reserva'],
    ] as const;
    const qc = await disparar(useSalvarPreferencias, {}, 'PUT /api/v1/preferencias', {}, chaves);
    esperarInvalidadas(qc, chaves);
  });
});
