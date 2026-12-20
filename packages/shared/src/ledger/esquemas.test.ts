import { describe, expect, test } from 'bun:test';
import {
  dataCivilSchema,
  edicaoEmLoteSchema,
  exportarMesQuerySchema,
  filtroLancamentosSchema,
  lancamentoAtualizacaoSchema,
  lancamentoEntradaSchema,
  moverCompetenciaSchema,
} from './esquemas';

const base = { valor: 4590, estabelecimento: ' Comper ', meioPagamentoId: 1, responsavelId: 2 };

function mensagens(r: { success: boolean; error?: { issues: { message: string; path: PropertyKey[] }[] } }) {
  return r.error?.issues ?? [];
}

describe('lancamentoEntradaSchema', () => {
  test('padrões', () => {
    const v = lancamentoEntradaSchema.parse(base);
    expect(v.tipo).toBe('DESPESA');
    expect(v.estabelecimento).toBe('Comper');
    expect(v.categoriaId).toBeNull();
    expect(v.observacao).toBeNull();
    expect(v.competencia).toBeNull();
    expect(v.confirmarDuplicidade).toBe(false);
  });
  test('valor inválido', () => {
    const r = lancamentoEntradaSchema.safeParse({ ...base, valor: 0 });
    expect(mensagens(r)[0]?.message).toBe('Informe um valor maior que zero.');
    expect(lancamentoEntradaSchema.safeParse({ ...base, valor: 1.5 }).success).toBe(false);
  });
  test('RN-LAN: reserva só em despesa', () => {
    const r = lancamentoEntradaSchema.safeParse({ ...base, tipo: 'RECEITA', pagoComReserva: true });
    expect(mensagens(r).some((i) => i.path[0] === 'pagoComReserva')).toBe(true);
  });
  test('data inválida e observação vazia', () => {
    const r = lancamentoEntradaSchema.safeParse({ ...base, data: '2026-02-30' });
    expect(mensagens(r)[0]?.message).toBe('Data inválida.');
    expect(lancamentoEntradaSchema.parse({ ...base, observacao: '  ' }).observacao).toBeNull();
  });
});

describe('lancamentoAtualizacaoSchema (RN-LAN-04/05)', () => {
  const put = { ...base, data: '2026-12-07' };
  test('competência omitida fica ausente; null e mês passam como vieram', () => {
    expect(lancamentoAtualizacaoSchema.parse(put).competencia).toBeUndefined();
    expect(lancamentoAtualizacaoSchema.parse({ ...put, competencia: null }).competencia).toBeNull();
    expect(lancamentoAtualizacaoSchema.parse({ ...put, competencia: '2027-01' }).competencia).toBe('2027-01');
  });
});

describe('filtroLancamentosSchema', () => {
  test('coerções e padrões', () => {
    expect(filtroLancamentosSchema.parse({ conferido: 'false', meioId: '3' })).toEqual({
      conferido: false,
      meioId: 3,
      pagina: 1,
      tamanho: 50,
    });
  });
  test('rejeições', () => {
    expect(filtroLancamentosSchema.safeParse({ categoriaId: '1', semCategoria: 'true' }).success).toBe(false);
    expect(filtroLancamentosSchema.safeParse({ tamanho: '101' }).success).toBe(false);
  });
});

describe('correções da revisão', () => {
  test('dataCivilSchema gera uma única issue para entrada malformada', () => {
    const r = dataCivilSchema.safeParse('abc');
    expect(r.error?.issues.length).toBe(1);
    expect(dataCivilSchema.safeParse('2026-02-28').success).toBe(true);
  });
  test('filtro: texto vazio ou só espaços vira ausente', () => {
    expect(filtroLancamentosSchema.parse({ texto: '   ' }).texto).toBeUndefined();
    expect(filtroLancamentosSchema.parse({ texto: '' }).texto).toBeUndefined();
    expect(filtroLancamentosSchema.parse({ texto: ' pão ' }).texto).toBe('pão');
  });
});

test('estabelecimento que normaliza para vazio é recusado com "Informe o estabelecimento."', () => {
  for (const estabelecimento of ['-', '?', '***', ' - ']) {
    const r = lancamentoEntradaSchema.safeParse({ ...base, estabelecimento });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => [i.path.join('.'), i.message])).toEqual([
      ['estabelecimento', 'Informe o estabelecimento.'],
    ]);
  }
  expect(lancamentoEntradaSchema.safeParse({ ...base, estabelecimento: 'C&A' }).success).toBe(true);
});

describe('moverCompetenciaSchema (HU-21 #2)', () => {
  test('confirmarConferido é opcional (false) e a competência é validada', () => {
    expect(moverCompetenciaSchema.parse({ competencia: '2027-01' })).toEqual({
      competencia: '2027-01',
      confirmarConferido: false,
    });
    expect(moverCompetenciaSchema.safeParse({ competencia: '2027-13' }).success).toBe(false);
  });
});

describe('edicaoEmLoteSchema (Fase 5)', () => {
  const msg = (v: unknown) => edicaoEmLoteSchema.safeParse(v).error?.issues[0]?.message;
  test('aceita ids únicos com categoria', () => {
    expect(edicaoEmLoteSchema.safeParse({ ids: [1, 2], categoriaId: 3 }).success).toBe(true);
  });
  test('ids repetidos', () => {
    expect(msg({ ids: [1, 1], categoriaId: 3 })).toBe('Lançamentos repetidos.');
  });
  test('exige categoria, responsável ou etiqueta', () => {
    expect(msg({ ids: [1] })).toBe('Escolha a categoria, o responsável ou uma etiqueta.');
  });
  test('limites de quantidade', () => {
    const muitos = Array.from({ length: 101 }, (_, i) => i + 1);
    expect(edicaoEmLoteSchema.safeParse({ ids: muitos, categoriaId: 1 }).success).toBe(false);
    expect(msg({ ids: [], categoriaId: 1 })).toBe('Selecione ao menos um lançamento.');
  });
});

describe('exportarMesQuerySchema', () => {
  test('exige competência válida', () => {
    expect(exportarMesQuerySchema.safeParse({ competencia: '2026-12' }).success).toBe(true);
    expect(exportarMesQuerySchema.safeParse({}).success).toBe(false);
  });
});
