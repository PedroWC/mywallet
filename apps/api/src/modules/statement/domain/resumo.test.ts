import { describe, expect, test } from 'bun:test';
import { STATUS_PENDENTES as STATUS_PENDENTES_SHARED } from '@extrato/shared';
import { cand } from './casamento/apoio.test-util';
import { STATUS_PENDENTES, type StatusItem } from './fatura';
import { contarPorStatus, naoApareceram, pendencias, totalLancado, validarFechamento } from './resumo';

const contagem = (parcial: Partial<Record<StatusItem, number>>) => ({
  ...contarPorStatus([]),
  ...parcial,
});

describe('contarPorStatus', () => {
  test('todas as chaves, zero inclusive', () => {
    expect(
      contarPorStatus([{ status: 'CONFERIDO' }, { status: 'CONFERIDO' }, { status: 'IGNORADO' }]),
    ).toEqual({
      PENDENTE: 0,
      CONFERIDO: 2,
      PROVAVEL: 0,
      DIVERGENTE: 0,
      SO_NA_FATURA: 0,
      DUPLICADO: 0,
      IGNORADO: 1,
    });
  });
});

describe('totalLancado', () => {
  test('DESPESA 4590 + 750 e ESTORNO 2000 → 3340', () => {
    expect(
      totalLancado([
        cand(1, '2026-12-01', 'a', 4590),
        cand(2, '2026-12-01', 'b', 750),
        cand(3, '2026-12-01', 'c', 2000, { tipo: 'ESTORNO' }),
      ]),
    ).toBe(3340);
  });
  test('vazio → 0', () => expect(totalLancado([])).toBe(0));
});

describe('naoApareceram (RN-FAT-12)', () => {
  test('exclui os vinculados, inclusive sugestões PROVAVEL', () => {
    const cs = [cand(1, '2026-12-01', 'a', 1), cand(2, '2026-12-01', 'b', 2), cand(3, '2026-12-01', 'c', 3)];
    const itens = [
      { lancamentoId: 1, status: 'CONFERIDO' as const },
      { lancamentoId: 2, status: 'PROVAVEL' as const },
      { lancamentoId: null, status: 'SO_NA_FATURA' as const },
    ];
    expect(naoApareceram(cs, itens).map((c) => c.id)).toEqual([3]);
  });
});

describe('pendencias', () => {
  test('STATUS_PENDENTES do domínio espelha o de @extrato/shared', () => {
    expect(STATUS_PENDENTES).toEqual(STATUS_PENDENTES_SHARED);
  });
  test('só STATUS_PENDENTES com quantidade > 0', () => {
    expect(pendencias(contagem({ CONFERIDO: 3, PROVAVEL: 1, DUPLICADO: 2, IGNORADO: 4 }))).toEqual([
      { status: 'PROVAVEL', quantidade: 1 },
      { status: 'DUPLICADO', quantidade: 2 },
    ]);
  });
});

describe('validarFechamento (RN-FAT-17)', () => {
  test('HU-22 #2: 1 PROVAVEL → FATURA_COM_PENDENCIAS com a lista', () => {
    const r = validarFechamento({ contagem: contagem({ PROVAVEL: 1 }), diferenca: 0, nota: null });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erro.code).toBe('FATURA_COM_PENDENCIAS');
    expect(r.erro.detalhes).toEqual({ pendencias: [{ status: 'PROVAVEL', quantidade: 1 }] });
  });
  test('HU-22 #3: diferença 4961 sem nota → NOTA_FECHAMENTO_OBRIGATORIA', () => {
    const r = validarFechamento({ contagem: contagem({ CONFERIDO: 2 }), diferenca: 4961, nota: null });
    expect(r.ok ? null : r.erro.code).toBe('NOTA_FECHAMENTO_OBRIGATORIA');
  });
  test('nota só com espaços não vale', () => {
    const r = validarFechamento({ contagem: contagem({}), diferenca: -10, nota: '   ' });
    expect(r.ok ? null : r.erro.code).toBe('NOTA_FECHAMENTO_OBRIGATORIA');
  });
  test('diferença com nota → ok', () => {
    expect(validarFechamento({ contagem: contagem({}), diferenca: 4961, nota: 'IOF da próxima' }).ok).toBe(
      true,
    );
  });
  test('diferença 0 sem nota → ok', () => {
    expect(validarFechamento({ contagem: contagem({ CONFERIDO: 5 }), diferenca: 0, nota: null }).ok).toBe(
      true,
    );
  });
});
