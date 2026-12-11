import { describe, expect, test } from 'bun:test';
import { cand } from './casamento/apoio.test-util';
import type { FaturaItem, StatusItem } from './fatura';
import { type AcaoResolucao, type PlanoResolucao, planejarResolucao } from './resolucao';

function fi(status: StatusItem, extra: Partial<FaturaItem> = {}): FaturaItem {
  return {
    id: 1,
    ordem: 1,
    data: '2026-12-09',
    descricaoOriginal: 'DROGARIA',
    descricaoNormalizada: 'drogaria',
    valor: 1250,
    parcelaNumero: null,
    parcelaTotal: null,
    categoria: 'COMPRA',
    lancamentoId: null,
    status,
    pontuacao: null,
    decisaoUsuario: false,
    nota: null,
    ...extra,
  };
}

function plano(item: FaturaItem, acao: AcaoResolucao): PlanoResolucao {
  const r = planejarResolucao(item, acao);
  if (!r.ok) throw new Error(`esperava ok, veio ${r.erro.code}`);
  return r.valor;
}

function codigo(item: FaturaItem, acao: AcaoResolucao): string | null {
  const r = planejarResolucao(item, acao);
  return r.ok ? null : r.erro.code;
}

const TODOS: StatusItem[] = [
  'PENDENTE',
  'CONFERIDO',
  'PROVAVEL',
  'DIVERGENTE',
  'SO_NA_FATURA',
  'DUPLICADO',
  'IGNORADO',
];

function recusados(aceitos: StatusItem[], montar: (s: StatusItem) => FaturaItem, acao: AcaoResolucao) {
  for (const s of TODOS.filter((x) => !aceitos.includes(x))) {
    expect([s, codigo(montar(s), acao)]).toEqual([s, 'ACAO_INVALIDA_PARA_ITEM']);
  }
}

describe('planejarResolucao — CONFIRMAR', () => {
  test('HU-20 #1: PROVAVEL → CONFERIDO, decisão e conferir [lid]', () => {
    expect(plano(fi('PROVAVEL', { lancamentoId: 10, pontuacao: 85 }), { acao: 'CONFIRMAR' })).toEqual({
      noop: false,
      item: { status: 'CONFERIDO', lancamentoId: 10, decisaoUsuario: true, nota: null, pontuacao: 85 },
      conferir: [10],
      desconferir: [],
      criarLancamento: false,
      ajustar: [],
      recasar: null,
    });
  });
  test('em CONFERIDO → noop', () => {
    const p = plano(fi('CONFERIDO', { lancamentoId: 10 }), { acao: 'CONFIRMAR' });
    expect(p.noop).toBe(true);
    expect(p.conferir).toEqual([]);
  });
  test('demais estados recusados', () => {
    recusados(['PROVAVEL', 'CONFERIDO'], (s) => fi(s, { lancamentoId: 10 }), { acao: 'CONFIRMAR' });
  });
});

describe('planejarResolucao — VINCULAR (HU-20 #5)', () => {
  const l = cand(20, '2026-12-08', 'Drogaria', 1250);
  test('valor igual → CONFERIDO e conferir [id]; solta a sugestão anterior', () => {
    expect(
      plano(fi('PROVAVEL', { lancamentoId: 10, pontuacao: 80 }), { acao: 'VINCULAR', lancamento: l }),
    ).toEqual({
      noop: false,
      item: { status: 'CONFERIDO', lancamentoId: 20, decisaoUsuario: true, nota: null, pontuacao: null },
      conferir: [20],
      desconferir: [],
      criarLancamento: false,
      ajustar: [],
      recasar: null,
    });
  });
  test('valor diferente → DIVERGENTE sem conferir', () => {
    const p = plano(fi('SO_NA_FATURA'), { acao: 'VINCULAR', lancamento: { ...l, valor: 999 } });
    expect(p.item).toMatchObject({ status: 'DIVERGENTE', lancamentoId: 20, decisaoUsuario: true });
    expect(p.conferir).toEqual([]);
  });
  test('aceito em PROVAVEL, DIVERGENTE, SO_NA_FATURA e DUPLICADO', () => {
    for (const s of ['PROVAVEL', 'DIVERGENTE', 'SO_NA_FATURA', 'DUPLICADO'] as const) {
      expect(planejarResolucao(fi(s), { acao: 'VINCULAR', lancamento: l }).ok).toBe(true);
    }
    recusados(['PROVAVEL', 'DIVERGENTE', 'SO_NA_FATURA', 'DUPLICADO'], (s) => fi(s), {
      acao: 'VINCULAR',
      lancamento: l,
    });
  });
  test('RN-FAT-13: VINCULAR item ESTORNO a lançamento DESPESA → LANCAMENTO_INCOMPATIVEL', () => {
    const e = fi('SO_NA_FATURA', { valor: -2000, categoria: 'ESTORNO' });
    expect(codigo(e, { acao: 'VINCULAR', lancamento: { ...l, valor: 2000 } })).toBe(
      'LANCAMENTO_INCOMPATIVEL',
    );
    const p = plano(e, { acao: 'VINCULAR', lancamento: { ...l, valor: 2000, tipo: 'ESTORNO' } });
    expect(p.item.status).toBe('CONFERIDO');
  });
  test('item de compra com lançamento ESTORNO → LANCAMENTO_INCOMPATIVEL', () => {
    expect(codigo(fi('SO_NA_FATURA'), { acao: 'VINCULAR', lancamento: { ...l, tipo: 'ESTORNO' } })).toBe(
      'LANCAMENTO_INCOMPATIVEL',
    );
  });
});

describe('planejarResolucao — CRIAR_LANCAMENTO (HU-20 #2, #6)', () => {
  test('SO_NA_FATURA e DUPLICADO → criarLancamento, CONFERIDO, decisão', () => {
    for (const s of ['SO_NA_FATURA', 'DUPLICADO'] as const) {
      expect(plano(fi(s), { acao: 'CRIAR_LANCAMENTO' })).toEqual({
        noop: false,
        item: { status: 'CONFERIDO', lancamentoId: null, decisaoUsuario: true, nota: null, pontuacao: null },
        conferir: [],
        desconferir: [],
        criarLancamento: true,
        ajustar: [],
        recasar: null,
      });
    }
  });
  test('reenvio em CONFERIDO com lançamento → noop', () => {
    const p = plano(fi('CONFERIDO', { lancamentoId: 30, decisaoUsuario: true }), {
      acao: 'CRIAR_LANCAMENTO',
    });
    expect(p.noop).toBe(true);
    expect(p.criarLancamento).toBe(false);
  });
  test('demais estados recusados', () => {
    recusados(['SO_NA_FATURA', 'DUPLICADO', 'CONFERIDO'], (s) => fi(s), { acao: 'CRIAR_LANCAMENTO' });
    expect(codigo(fi('CONFERIDO'), { acao: 'CRIAR_LANCAMENTO' })).toBe('ACAO_INVALIDA_PARA_ITEM');
  });
});

describe('planejarResolucao — AJUSTAR (HU-20 #3)', () => {
  test('DIVERGENTE → ajustar campos, CONFERIDO, conferir [lid]', () => {
    expect(
      plano(fi('DIVERGENTE', { lancamentoId: 10, pontuacao: 76 }), { acao: 'AJUSTAR', campos: ['VALOR'] }),
    ).toEqual({
      noop: false,
      item: { status: 'CONFERIDO', lancamentoId: 10, decisaoUsuario: true, nota: null, pontuacao: 76 },
      conferir: [10],
      desconferir: [],
      criarLancamento: false,
      ajustar: ['VALOR'],
      recasar: null,
    });
  });
  test('PROVAVEL com lançamento → ajusta a data', () => {
    const p = plano(fi('PROVAVEL', { lancamentoId: 10 }), { acao: 'AJUSTAR', campos: ['DATA'] });
    expect(p.ajustar).toEqual(['DATA']);
    expect(p.item.status).toBe('CONFERIDO');
  });
  test('campos vazios → recusado', () => {
    expect(codigo(fi('DIVERGENTE', { lancamentoId: 10 }), { acao: 'AJUSTAR', campos: [] })).toBe(
      'ACAO_INVALIDA_PARA_ITEM',
    );
  });
  test('sem lançamento ou em outros estados → recusado', () => {
    expect(codigo(fi('PROVAVEL'), { acao: 'AJUSTAR', campos: ['DATA'] })).toBe('ACAO_INVALIDA_PARA_ITEM');
    expect(codigo(fi('DIVERGENTE'), { acao: 'AJUSTAR', campos: ['DATA'] })).toBe('ACAO_INVALIDA_PARA_ITEM');
    recusados(['PROVAVEL', 'DIVERGENTE'], (s) => fi(s, { lancamentoId: 10 }), {
      acao: 'AJUSTAR',
      campos: ['VALOR'],
    });
  });
});

describe('planejarResolucao — IGNORAR e DESFAZER (HU-20 #4, #6)', () => {
  test('IGNORAR em PROVAVEL solta o lançamento e guarda a nota', () => {
    expect(
      plano(fi('PROVAVEL', { lancamentoId: 10, pontuacao: 85 }), { acao: 'IGNORAR', nota: 'repetida' }),
    ).toEqual({
      noop: false,
      item: {
        status: 'IGNORADO',
        lancamentoId: null,
        decisaoUsuario: true,
        nota: 'repetida',
        pontuacao: null,
      },
      conferir: [],
      desconferir: [],
      criarLancamento: false,
      ajustar: [],
      recasar: null,
    });
  });
  test('IGNORAR aceito em PROVAVEL, DIVERGENTE, SO_NA_FATURA, DUPLICADO; em IGNORADO → noop', () => {
    for (const s of ['PROVAVEL', 'DIVERGENTE', 'SO_NA_FATURA', 'DUPLICADO'] as const) {
      expect(plano(fi(s), { acao: 'IGNORAR', nota: null }).item.status).toBe('IGNORADO');
    }
    expect(plano(fi('IGNORADO', { decisaoUsuario: true }), { acao: 'IGNORAR', nota: null }).noop).toBe(true);
    recusados(['PROVAVEL', 'DIVERGENTE', 'SO_NA_FATURA', 'DUPLICADO', 'IGNORADO'], (s) => fi(s), {
      acao: 'IGNORAR',
      nota: null,
    });
  });
  test('HU-20 #4: IGNORAR e depois DESFAZER → sem decisão, sem nota e recasar', () => {
    const ignorado = plano(fi('SO_NA_FATURA'), { acao: 'IGNORAR', nota: 'não é meu' });
    const depois = fi(ignorado.item.status, ignorado.item);
    expect(plano(depois, { acao: 'DESFAZER' })).toEqual({
      noop: false,
      item: { status: 'PENDENTE', lancamentoId: null, decisaoUsuario: false, nota: null, pontuacao: null },
      conferir: [],
      desconferir: [],
      criarLancamento: false,
      ajustar: [],
      recasar: { semLancamentoId: null },
    });
  });
  test('DESFAZER em CONFERIDO desconfere e recasa sem o lançamento solto', () => {
    expect(plano(fi('CONFERIDO', { lancamentoId: 10, pontuacao: 95 }), { acao: 'DESFAZER' })).toEqual({
      noop: false,
      item: { status: 'PENDENTE', lancamentoId: null, decisaoUsuario: false, nota: null, pontuacao: null },
      conferir: [],
      desconferir: [10],
      criarLancamento: false,
      ajustar: [],
      recasar: { semLancamentoId: 10 },
    });
  });
  test('DESFAZER em IGNORADO automático (PAGAMENTO, sem decisão) → ACAO_INVALIDA_PARA_ITEM', () => {
    const pagamento = fi('IGNORADO', { categoria: 'PAGAMENTO', valor: -5000 });
    expect(codigo(pagamento, { acao: 'DESFAZER' })).toBe('ACAO_INVALIDA_PARA_ITEM');
  });
  test('DESFAZER recusado nos demais estados', () => {
    recusados(['CONFERIDO', 'IGNORADO'], (s) => fi(s, { decisaoUsuario: true }), { acao: 'DESFAZER' });
  });
});
